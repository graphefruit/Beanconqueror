import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonButton,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonNote,
  IonToggle,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { flashOutline } from 'ionicons/icons';

import { CapacitorHttp } from '@capacitor/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { buildWebhookHeaders } from '../../../classes/settings/brewByWeightWebhook';
import { ChoiceRowComponent } from '../../../components/ui/choice-row/choice-row.component';
import {
  choiceLabel,
  ChoiceOption,
} from '../../../components/ui/choice-sheet/choice-sheet.component';
import { ControlDescriptionDirective } from '../../../directive/control-description.directive';
import { WEBHOOK_AUTH_TYPE_ENUM } from '../../../enums/settings/webhookAuthType';
import { UIAlert } from '../../../services/uiAlert';
import { UIToast } from '../../../services/uiToast';
import {
  isPlainHttpUrl,
  webhookUrlWithScheme,
} from '../../../stores/settings/settings-rules';
import { openChoice } from '../group/open-choice';
import { SectionTitleComponent } from '../group/section-title.component';
import { SettingsEditor } from '../settings-editor';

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
  styleUrl: './settings-section.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    TranslatePipe,
    ControlDescriptionDirective,
    ChoiceRowComponent,
    SectionTitleComponent,
    IonList,
    IonItem,
    IonLabel,
    IonToggle,
    IonInput,
    IonNote,
    IonButton,
    IonIcon,
  ],
})
export class SettingsWebhookComponent {
  private readonly uiAlert = inject(UIAlert);
  private readonly uiToast = inject(UIToast);
  private readonly translate = inject(TranslateService);
  private readonly openChoice = openChoice();
  // A field, because the plugin proxy cannot be spied on and unit tests
  // replace it here.
  private readonly http = CapacitorHttp;

  protected readonly editor = new SettingsEditor();
  protected readonly settings = this.editor.settings;
  protected readonly webhookAuthTypeEnum = WEBHOOK_AUTH_TYPE_ENUM;
  protected readonly authTypeLabel = computed(() =>
    choiceLabel(AUTH_TYPES, this.settings().brew_by_weight_webhook.authType),
  );
  protected readonly isPlainHttp = computed(() =>
    isPlainHttpUrl(this.settings().brew_by_weight_webhook?.url),
  );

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
    const url = webhook?.url?.trim();
    if (!url) {
      return;
    }
    try {
      await this.http.get({ url, headers: buildWebhookHeaders(webhook) });
      void this.uiToast.showInfoToastBottom(
        'BREW_BY_WEIGHT_WEBHOOK.TEST_SUCCESS',
      );
    } catch {
      void this.uiAlert.showMessage(
        'BREW_BY_WEIGHT_WEBHOOK.TEST_FAILED',
        undefined,
        undefined,
        true,
      );
    }
  }
}
