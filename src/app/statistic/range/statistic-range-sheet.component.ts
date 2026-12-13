import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonDatetime,
  IonDatetimeButton,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonPopover,
  IonTitle,
  IonToolbar,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';
import moment from 'moment';

import {
  ChoiceRowsComponent,
  ChoiceRowsOption,
} from '../../../components/ui/choice-rows/choice-rows.component';
import { DatetimeButtonLabelDirective } from '../../../directive/datetime-button-label.directive';
import { DatetimeLanguageDirective } from '../../../directive/datetime-language.directive';
import {
  resolveQuickRange,
  STATISTIC_RANGE_MODE,
} from '../../../services/statistic/statistic-date-range';
import { StatisticRangePlace } from '../../../stores/brews/statistic-rules';
import { StatisticRangeStore } from '../../../stores/statistics/statistic-range.store';
import { StatisticStore } from '../../../stores/statistics/statistic.store';
import { injectStatisticTexts } from '../statistic-texts';
import { RANGE_WORDS, rangeHint } from '../statistic-view';

/** The `ionChange` of a date field. */
interface DateChange {
  detail?: { value?: string | string[] | null };
}

function dateOf(event: DateChange): string | undefined {
  const value = event?.detail?.value;
  return (Array.isArray(value) ? value[0] : value) || undefined;
}

const MODES: readonly STATISTIC_RANGE_MODE[] = [
  'ALL',
  'THIS_MONTH',
  'LAST_MONTH',
  'THIS_YEAR',
  'CUSTOM',
];

/**
 * The sheet "Period" (V5 T11): the five periods with their app words and what
 * they mean today. A tap, Space or Enter takes a period and closes the sheet;
 * the arrow keys only go through them. "Custom" stays open with "From" and
 * "To" below, the focus on "From"; it closes once "To" is chosen, or with ×.
 */
@Component({
  selector: 'app-statistic-range-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    FormsModule,
    TranslatePipe,
    ChoiceRowsComponent,
    DatetimeButtonLabelDirective,
    DatetimeLanguageDirective,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonButtons,
    IonButton,
    IonIcon,
    IonContent,
    IonList,
    IonItem,
    IonLabel,
    IonDatetime,
    IonDatetimeButton,
    IonPopover,
  ],
  templateUrl: './statistic-range-sheet.component.html',
  styleUrl: './statistic-range-sheet.component.scss',
})
export class StatisticRangeSheetComponent {
  private readonly range = inject(StatisticRangeStore);
  private readonly store = inject(StatisticStore);
  private readonly modalController = inject(ModalController);
  private readonly injector = inject(Injector);
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly texts = injectStatisticTexts();
  private readonly rows = viewChild.required(
    ChoiceRowsComponent<STATISTIC_RANGE_MODE>,
  );

  /** Where the period is chosen, which says since when all time counts. */
  public readonly place = input<StatisticRangePlace>('overview');

  protected readonly mode = computed(() => this.range.range().mode);
  protected readonly options = computed(
    (): ChoiceRowsOption<STATISTIC_RANGE_MODE>[] => {
      const texts = this.texts();
      const now = this.now();
      const first = this.store.since()[this.place()];
      const current = this.range.range();
      return MODES.map((mode) => ({
        value: mode,
        label: texts.translate(RANGE_WORDS[mode]),
        hint: rangeHint(
          texts,
          mode === 'CUSTOM' && current.mode === 'CUSTOM'
            ? current
            : mode === 'CUSTOM'
              ? this.custom()
              : resolveQuickRange(mode, now),
          now,
          first,
        ),
      }));
    },
  );
  protected readonly customStart = signal(this.startOf());
  protected readonly customEnd = signal(this.endOf());

  public constructor() {
    addIcons({ closeOutline });
    // Ionic shows its modal after the content is rendered; the chosen row
    // comes into view and takes the focus once the sheet stands.
    afterNextRender(() => {
      const modal = this.host.closest('ion-modal');
      const reveal = () => {
        this.rows().reveal();
        this.rows().focus(this.mode());
      };
      if (modal) {
        modal.addEventListener('ionModalDidPresent', reveal, { once: true });
      } else {
        reveal();
      }
    });
  }

  private now(): number {
    return Math.floor(Date.now() / 1000);
  }

  private startOf(): string {
    const current = this.range.range();
    return current.mode === 'CUSTOM' && current.start !== null
      ? moment.unix(current.start).format()
      : moment().startOf('month').format();
  }

  private endOf(): string {
    const current = this.range.range();
    return current.mode === 'CUSTOM' && current.end !== null
      ? moment.unix(current.end).format()
      : moment().endOf('day').format();
  }

  /** The custom period of the two dates, the earlier one first. */
  private custom() {
    let start = moment(this.customStart()).startOf('day').unix();
    let end = moment(this.customEnd()).endOf('day').unix();
    if (start > end) {
      start = moment(this.customEnd()).startOf('day').unix();
      end = moment(this.customStart()).endOf('day').unix();
    }
    return { mode: 'CUSTOM' as const, start, end };
  }

  protected choose(mode: STATISTIC_RANGE_MODE): void {
    if (mode !== 'CUSTOM') {
      this.range.set(resolveQuickRange(mode, this.now()));
      void this.close();
      return;
    }
    this.range.set(this.custom());
    afterNextRender(() => this.focusFrom(), { injector: this.injector });
  }

  /**
   * Ionic draws the button of "From" only once it has found its calendar; the
   * focus waits for it a few frames at most.
   */
  private focusFrom(frames = 10): void {
    const host = this.host.querySelector<HTMLElement>(
      'ion-datetime-button.from',
    );
    const button = host?.shadowRoot?.querySelector<HTMLElement>('button');
    if (button) {
      button.focus();
    } else if (frames > 0 && host) {
      requestAnimationFrame(() => this.focusFrom(frames - 1));
    }
  }

  protected changedStart(event: DateChange, popover: IonPopover): void {
    const value = dateOf(event);
    if (value) {
      this.customStart.set(value);
    }
    this.range.set(this.custom());
    void popover.dismiss();
  }

  protected changedEnd(event: DateChange, popover: IonPopover): void {
    const value = dateOf(event);
    if (value) {
      this.customEnd.set(value);
    }
    this.range.set(this.custom());
    void popover.dismiss();
    void this.close();
  }

  protected async close(): Promise<void> {
    await this.modalController.dismiss(undefined, 'cancel');
  }
}
