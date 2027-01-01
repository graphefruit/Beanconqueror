import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonButton,
  IonIcon,
  IonInput,
  IonItem,
  IonList,
  IonToggle,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { flashOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { testBrewByWeightWebhook } from '../../../classes/settings/brewByWeightWebhook';
import { WEBHOOK_LAG } from '../../../classes/settings/webhook-lag';
import { NoteLineComponent } from '../../../components/brews/note-line/note-line.component';
import { ChoiceRowComponent } from '../../../components/ui/choice-row/choice-row.component';
import {
  choiceLabel,
  ChoiceOption,
} from '../../../components/ui/choice-sheet/choice-sheet.component';
import { LagCardComponent } from '../../../components/ui/lag-card/lag-card.component';
import { StepperComponent } from '../../../components/ui/stepper/stepper.component';
import { ControlDescriptionDirective } from '../../../directive/control-description.directive';
import { WEBHOOK_AUTH_TYPE_ENUM } from '../../../enums/settings/webhookAuthType';
import { LocalNetworkAccess } from '../../../services/local-network-access.service';
import { UIAlert } from '../../../services/uiAlert';
import { UILog } from '../../../services/uiLog';
import { UIToast } from '../../../services/uiToast';
import { lagDiffers } from '../../../stores/preparations/lag-rules';
import { secondsText } from '../../../stores/preparations/machine-rules';
import {
  isPlainHttpUrl,
  webhookDefaultWeight,
  webhookLag,
  webhookUrlWithScheme,
} from '../../../stores/settings/settings-rules';
import { announceStep, openChoice } from '../group/open-choice';
import { SectionCardComponent } from '../group/section-card.component';
import { SettingsEditor } from '../settings-editor';

/** Where the stepper starts when switched on: a double espresso. */
const START_GRAMS = 36;

const AUTH_TYPES: readonly ChoiceOption<WEBHOOK_AUTH_TYPE_ENUM>[] = [
  {
    value: WEBHOOK_AUTH_TYPE_ENUM.NONE,
    label: 'BREW_BY_WEIGHT_WEBHOOK.AUTH_NONE',
  },
  {
    value: WEBHOOK_AUTH_TYPE_ENUM.BEARER,
    label: 'BREW_BY_WEIGHT_WEBHOOK.AUTH_BEARER',
  },
  {
    value: WEBHOOK_AUTH_TYPE_ENUM.BASIC,
    label: 'BREW_BY_WEIGHT_WEBHOOK.AUTH_BASIC',
  },
  {
    value: WEBHOOK_AUTH_TYPE_ENUM.HEADER,
    label: 'BREW_BY_WEIGHT_WEBHOOK.AUTH_HEADER',
  },
];

@Component({
  selector: 'app-settings-webhook',
  templateUrl: './settings-webhook.component.html',
  styleUrls: ['./settings-section.scss', './settings-webhook.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    TranslatePipe,
    ControlDescriptionDirective,
    ChoiceRowComponent,
    LagCardComponent,
    NoteLineComponent,
    StepperComponent,
    SectionCardComponent,
    IonList,
    IonItem,
    IonToggle,
    IonInput,
    IonButton,
    IonIcon,
  ],
})
export class SettingsWebhookComponent {
  private readonly uiAlert = inject(UIAlert);
  private readonly uiToast = inject(UIToast);
  private readonly translate = inject(TranslateService);
  private readonly openChoice = openChoice();
  private readonly uiLog = inject(UILog);
  private readonly network = inject(LocalNetworkAccess);

  protected readonly editor = new SettingsEditor();
  protected readonly settings = this.editor.settings;
  protected readonly webhookAuthTypeEnum = WEBHOOK_AUTH_TYPE_ENUM;
  protected readonly authTypeLabel = computed(() =>
    choiceLabel(AUTH_TYPES, this.settings().brew_by_weight_webhook.authType),
  );
  protected readonly isPlainHttp = computed(() =>
    isPlainHttpUrl(this.settings().brew_by_weight_webhook?.url),
  );
  private readonly lag = computed(() =>
    webhookLag(this.settings().brew_by_weight_webhook),
  );
  private readonly lagCard = viewChild(LagCardComponent, {
    read: ElementRef<HTMLElement>,
  });
  protected readonly announce = announceStep();
  /** "Off" for 0; + then starts from a double espresso. */
  protected readonly targetWeight = computed(() => {
    const grams = webhookDefaultWeight(this.settings().brew_by_weight_webhook);
    return { value: grams > 0 ? grams : START_GRAMS, off: grams === 0 };
  });
  protected readonly lagSeconds = computed(() =>
    secondsText(this.lag(), this.language()),
  );
  protected readonly resetSeconds = computed(() =>
    secondsText(WEBHOOK_LAG, this.language()),
  );
  protected readonly lagChanged = computed(() =>
    lagDiffers(this.lag(), WEBHOOK_LAG),
  );

  /**
   * Starts learning the lag again, with Undo as on the machine page; the
   * focus stays with the lag.
   */
  protected async resetLag(): Promise<void> {
    const before = this.settings().brew_by_weight_webhook.learnedLagTime;
    await this.editor.change({
      brew_by_weight_webhook: { learnedLagTime: WEBHOOK_LAG },
    });
    this.lagCard()?.nativeElement.focus();
    const undo = await this.uiToast.showUndoToast(
      'PREPARATION_MACHINE_LAG_RESET_UNDO',
      { seconds: this.resetSeconds() },
    );
    if (undo) {
      await this.editor.change({
        brew_by_weight_webhook: { learnedLagTime: before },
      });
      this.uiToast.announceUndone();
    }
  }

  private language(): string {
    return (
      this.translate.getCurrentLang() ||
      this.translate.getFallbackLang() ||
      'en'
    );
  }

  protected async chooseAuthType(): Promise<void> {
    const current = this.settings().brew_by_weight_webhook.authType;
    const authType = await this.openChoice(
      this.translate.instant('BREW_BY_WEIGHT_WEBHOOK.AUTH_TYPE'),
      AUTH_TYPES,
      current,
    );
    if (authType !== undefined && authType !== current) {
      await this.editor.change({ brew_by_weight_webhook: { authType } });
    }
  }

  public constructor() {
    addIcons({ flashOutline });
  }

  protected normalizeUrl(): void {
    const url = webhookUrlWithScheme(
      this.settings().brew_by_weight_webhook?.url,
    );
    if (url !== undefined) {
      void this.editor.change({ brew_by_weight_webhook: { url } });
    }
  }

  protected async testWebhook(): Promise<void> {
    const webhook = this.settings().brew_by_weight_webhook;
    if (!webhook?.url?.trim()) {
      return;
    }
    if (!(await this.network.allowedOrTold(webhook.url, 'always'))) {
      return;
    }
    const result = await testBrewByWeightWebhook(webhook, this.uiLog);
    if (result.ok) {
      void this.uiToast.showInfoToast('BREW_BY_WEIGHT_WEBHOOK.TEST_SUCCESS');
    } else if (result.status !== undefined) {
      void this.uiAlert.showMessage(
        this.translate.instant('BREW_BY_WEIGHT_WEBHOOK.TEST_ERROR_STATUS', {
          status: result.status,
        }),
      );
    } else {
      void this.uiAlert.showMessage(
        'BREW_BY_WEIGHT_WEBHOOK.TEST_FAILED',
        undefined,
        undefined,
        true,
      );
    }
  }
}
