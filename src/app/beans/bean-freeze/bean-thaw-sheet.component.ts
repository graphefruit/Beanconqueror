import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';

import {
  IonButton,
  IonContent,
  IonFooter,
  IonModalToken,
  IonToggle,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import {
  appTextScale,
  LARGE_TEXT_SCALE,
} from '../../../classes/angular/text-scale';
import {
  ChoiceRowsComponent,
  ChoiceRowsOption,
} from '../../../components/ui/choice-rows/choice-rows.component';
import {
  setSheetDismissible,
  SheetHeadComponent,
} from '../../../components/ui/sheet-head/sheet-head.component';
import { closeSheet } from '../../../components/ui/sheet/open-sheet';
import { StepperComponent } from '../../../components/ui/stepper/stepper.component';
import { IBean } from '../../../interfaces/bean/iBean';
import { focusWhenShown } from '../../../services/a11y/focus-when-shown';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { UIAlert } from '../../../services/uiAlert';
import { UILog } from '../../../services/uiLog';
import { portionsRest } from '../../../stores/beans/bean-card-rules';
import {
  BeanFreezeCommands,
  Thawed,
} from '../../../stores/beans/bean-freeze-commands';
import { freezeRest, spelledId } from '../../../stores/beans/bean-freeze-rules';
import { gramsText } from '../../../stores/beans/bean-page-rules';
import {
  frozenBagmates,
  thawAge,
  thawFigures,
  ThawMode,
  thawsWhole,
} from '../../../stores/beans/bean-thaw-rules';
import {
  BeanUsageStore,
  NO_USAGE,
} from '../../../stores/beans/bean-usage.store';
import { BeanStore } from '../../../stores/beans/bean.store';
import { AppClock } from '../../../stores/core/app-clock';
import { countKey } from '../../../stores/core/count-key';
import { pluralKey } from '../../../stores/core/plural-key';
import { DeepReadonly } from '../../../stores/core/read-only';
import { costValue } from '../../../stores/core/value-text';
import { portionNumbers } from '../../../stores/roasts/roast-rules';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { announceStep } from '../../settings/group/open-choice';
import { BeanPhotoCopies } from './bean-photo-copies';

/** Closed with this role after thawing, with a `ThawAnswer`. */
export const THAWED_ROLE = 'thawed';

export interface ThawAnswer {
  readonly thawed: Thawed;
  /** The photos copied for the part. */
  readonly photos: readonly string[];
}

/** A part starts at this many grams, less where the bean has little left. */
const START_GRAMS = 20;

/**
 * "Thaw Gesha": the whole portion or a part of it. Shows what stays frozen,
 * the share of the cost and the age of the bean afterwards. Nothing is
 * stored before the main button, which stores all with one save; when that
 * fails the sheet stays open and nothing has changed.
 */
@Component({
  selector: 'app-bean-thaw-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page', '[class.large-text]': 'largeText()' },
  imports: [
    TranslatePipe,
    SheetHeadComponent,
    ChoiceRowsComponent,
    StepperComponent,
    IonButton,
    IonContent,
    IonFooter,
    IonToggle,
  ],
  templateUrl: './bean-thaw-sheet.component.html',
  // The rows and the foot are those of the freeze sheet.
  styleUrls: [
    './bean-freeze-sheet.component.scss',
    './bean-thaw-sheet.component.scss',
  ],
})
export class BeanThawSheetComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly hostModal = inject(IonModalToken, { optional: true });
  private readonly commands = inject(BeanFreezeCommands);
  private readonly photoCopies = inject(BeanPhotoCopies);
  private readonly usage = inject(BeanUsageStore).usage;
  private readonly entries = inject(BeanStore).entries;
  private readonly settings = inject(SettingsStore).settings;
  private readonly clock = inject(AppClock);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiLog = inject(UILog);
  protected readonly language = appLanguage();
  private readonly text = appText();
  private readonly say = announceStep();
  private readonly textScale = appTextScale();
  /** Large text: each stepper below its name. */
  protected readonly largeText = computed(
    () => this.textScale() >= LARGE_TEXT_SCALE,
  );

  public readonly bean = input.required<DeepReadonly<IBean>>();

  private readonly usedOf = computed(() => {
    const usage = this.usage();
    return (bean: DeepReadonly<IBean>) =>
      (usage.get(bean.config.uuid) ?? NO_USAGE).grams;
  });
  protected readonly rest = computed(() =>
    freezeRest(this.bean().weight, this.usedOf()(this.bean())),
  );
  /** The other portions on the card of its bag. */
  private readonly mates = computed(() =>
    frozenBagmates(this.bean(), this.entries()),
  );
  /** Its number on the card of its bag; 0 for a bean on a card of its own. */
  private readonly number = computed(() =>
    this.mates().length > 0
      ? (portionNumbers(this.entries()).get(this.bean().config.uuid) ?? 0)
      : 0,
  );

  protected readonly mode = signal<ThawMode>('whole');
  protected readonly grams = linkedSignal(() =>
    this.rest() > START_GRAMS
      ? START_GRAMS
      : Math.max(1, Math.floor(this.rest() / 2)),
  );
  protected readonly copyPhotos = signal(false);
  protected readonly saving = signal(false);

  protected readonly part = computed(() => this.mode() === 'part');
  protected readonly hasPhotos = computed(
    () => (this.bean().attachments?.length ?? 0) > 0,
  );
  private readonly request = computed(() => ({
    mode: this.mode(),
    grams: this.grams(),
  }));
  private readonly whole = computed(() =>
    thawsWhole(this.request(), this.rest()),
  );

  protected readonly title = computed(() =>
    this.text('BEAN_THAW_TITLE', { name: this.bean().name }),
  );
  /** "Portion 2 · e04ja7", said with "Frozen ID" before the spelled id. */
  protected readonly subtitle = computed(() => {
    const number = this.number();
    const state = number
      ? this.text('BEAN_CARD_PORTION', { number })
      : this.text('FROZEN_BEANS');
    const id = this.bean().frozenId;
    return {
      shown: [state, id].filter((part) => !!part).join(' · '),
      said: [
        state,
        id ? `${this.text('BEAN_DATA_FROZEN_ID')} ${spelledId(id)}` : '',
      ]
        .filter((part) => !!part)
        .join(', '),
    };
  });

  protected readonly modes = computed<readonly ChoiceRowsOption<ThawMode>[]>(
    () => {
      const grams = this.gramsText(this.rest());
      return [
        {
          value: 'whole',
          label: this.number()
            ? this.text('BEAN_THAW_WHOLE_PORTION', { grams })
            : this.text('BEAN_THAW_ALL', { grams }),
        },
        {
          value: 'part',
          label: this.text('BEAN_THAW_PART'),
          ...(this.rest() > 0
            ? {}
            : {
                hint: this.text('BEAN_FREEZE_PORTIONS_EMPTY'),
                disabled: true,
              }),
        },
      ];
    },
  );

  /** What stays frozen, the share of the cost and the age afterwards. */
  protected readonly rows = computed(() => {
    const figures = thawFigures(this.bean(), this.request(), this.rest());
    const rows: { label: string; sub?: string; value: string }[] = [];
    const number = this.number();
    if (!this.whole()) {
      rows.push({
        label: number
          ? this.text('BEAN_THAW_STAYS_FROZEN_OF', { number })
          : this.text('BEAN_THAW_STAYS_FROZEN'),
        value: this.gramsText(figures.staysFrozen),
      });
    } else if (number) {
      const bag = portionsRest(this.mates(), this.usedOf());
      const count = this.text(
        pluralKey('BEAN_CARD_PORTIONS', bag.count, this.language()),
        { count: bag.count },
      );
      rows.push({
        label:
          bag.count > 1
            ? this.text('BEAN_THAW_LEFT_IN_BAG')
            : this.text('BEAN_THAW_STAYS_FROZEN'),
        value: `${count} · ${this.gramsText(bag.grams)}`,
      });
    }
    if (figures.cost > 0) {
      rows.push({
        label: this.text('BEAN_THAW_COST'),
        value: costValue(
          figures.cost,
          this.language(),
          this.settings().currency,
        ).shown,
      });
    }
    const age = thawAge(this.bean(), this.clock.now());
    if (age) {
      const days = countKey('BEAN_AGE.DAYS', age.days, this.language());
      rows.push({
        label: this.text('BEAN_THAW_AGE'),
        ...(age.frozenDays > 0
          ? {
              sub: this.text(
                pluralKey(
                  'BEAN_THAW_AGE_COUNTED',
                  age.counted,
                  this.language(),
                ),
                { days: age.frozenDays, count: age.counted },
              ),
            }
          : {}),
        value: this.text(days.key, days.params),
      });
    }
    return rows;
  });

  protected readonly saveText = computed(() => {
    if (!this.whole()) {
      return this.text('BEAN_THAW_SAVE_PART', {
        grams: this.gramsText(this.grams()),
      });
    }
    return this.number()
      ? this.text('BEAN_THAW_SAVE_PORTION')
      : this.text('BEAN_ACTION_THAW');
  });

  public constructor() {
    afterNextRender(() =>
      focusWhenShown(this.host.nativeElement.querySelector('h1')),
    );
  }

  protected setMode(mode: ThawMode): void {
    this.mode.set(mode);
  }

  protected setGrams(grams: number | null): void {
    this.grams.set(grams ?? 1);
  }

  /** What the stepper says, followed by what stays frozen. */
  protected sayChange(message: string): void {
    const stays = this.rows()[0];
    this.say(stays ? `${message}. ${stays.label} ${stays.value}` : message);
  }

  protected close(from: EventTarget | null): void {
    void closeSheet(from);
  }

  protected async thaw(): Promise<void> {
    if (this.saving()) {
      return;
    }
    this.saving.set(true);
    setSheetDismissible(this.hostModal, false);
    const answer = await this.store();
    setSheetDismissible(this.hostModal, true);
    this.saving.set(false);
    if (answer) {
      await closeSheet(this.host.nativeElement, answer, THAWED_ROLE);
      return;
    }
    await this.uiAlert.showMessage(
      'BEAN_THAW_NOTHING_THAWED',
      'CARE',
      undefined,
      true,
    );
  }

  private async store(): Promise<ThawAnswer | undefined> {
    let photos: string[] = [];
    try {
      if (!this.whole() && this.copyPhotos() && this.hasPhotos()) {
        [photos] = await this.photoCopies.copies(this.bean().attachments, 1);
      }
      const thawed = await this.commands.thaw(this.bean().config.uuid, {
        ...this.request(),
        date: new Date(this.clock.now()).toISOString(),
        photos,
      });
      if (thawed) {
        return { thawed, photos };
      }
    } catch (error) {
      this.uiLog.error('Thaw bean - Not stored', error);
    }
    await this.photoCopies.remove(photos);
    return undefined;
  }

  private gramsText(value: number): string {
    return gramsText(value, this.language());
  }
}
