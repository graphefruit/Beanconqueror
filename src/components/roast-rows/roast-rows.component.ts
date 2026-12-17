import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForwardOutline } from 'ionicons/icons';

import moment from 'moment';

import { IBean } from '../../interfaces/bean/iBean';
import { appLanguage, appText } from '../../services/i18n/app-language';
import { AppClock } from '../../stores/core/app-clock';
import { numberText } from '../../stores/core/number-text';
import { pluralKey } from '../../stores/core/plural-key';
import { DeepReadonly } from '../../stores/core/read-only';
import { dayText } from '../../stores/core/value-text';
import { RoastingMachineStore } from '../../stores/roasting-machines/roasting-machine.store';
import {
  roastAmountText,
  RoastRow,
} from '../../stores/roasts/roast-history-rules';
import { PiecesComponent } from '../ui/pieces/pieces.component';

type BeanEntry = DeepReadonly<IBean>;

/** A roast as its row shows and says it. */
interface ShownRow {
  readonly key: string;
  readonly day: string;
  readonly pieces: readonly string[];
  readonly said: string;
  readonly bean: BeanEntry;
}

/**
 * The roasts of a green bean as compact rows, each one button: the day in
 * bold, "250 g → 212 g", the weight lost, the portions of a frozen bag and
 * the machine; the pieces wrap as a whole. A tap opens the roasted bean,
 * the first portion of a bag. Shortened (`total` above the rows), "All
 * roasts n ›" follows; roasts without a green bean weight are counted
 * below.
 */
@Component({
  selector: 'app-roast-rows',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, PiecesComponent],
  styles: `
    :host {
      display: block;
    }

    ul {
      margin: 0;
      padding: 0;
      list-style: none;
    }

    li + li,
    .all {
      border-block-start: 1px solid var(--bq-border-subtle);
    }

    .row {
      display: flex;
      align-items: center;
      gap: var(--bq-space-3);
      width: 100%;
      min-height: var(--bq-touch-target);
      padding: var(--bq-space-2) 0;
      border: 0;
      background: none;
      color: var(--bq-text-primary);
      font: inherit;
      font-size: var(--bq-type-body);
      line-height: var(--bq-leading-body);
      text-align: start;
      cursor: pointer;
    }

    .row:focus-visible {
      outline: var(--bq-focus-ring-width) solid var(--bq-focus-ring);
      outline-offset: var(--bq-focus-ring-offset);
    }

    app-pieces {
      flex: 1;
      min-width: 0;
      --bq-pieces-colour: var(--bq-text-primary);
    }

    .day {
      font-weight: 600;
    }

    .label {
      flex: 1;
      font-weight: 600;
    }

    .count {
      font-size: var(--bq-type-caption);
      color: var(--bq-text-secondary);
    }

    ion-icon {
      flex: none;
      font-size: 1.25em;
      color: var(--bq-text-secondary);
    }

    .note {
      margin: var(--bq-space-2) 0 0;
      font-size: var(--bq-type-caption);
      color: var(--bq-text-secondary);
    }
  `,
  template: `
    <ul>
      @for (row of shown(); track row.key) {
        <li>
          <button
            type="button"
            class="row"
            [attr.aria-label]="row.said"
            (click)="opened.emit(row.bean)"
          >
            <app-pieces
              aria-hidden="true"
              [lead]="row.day"
              [pieces]="row.pieces"
            />
            <ion-icon name="chevron-forward-outline" aria-hidden="true" />
          </button>
        </li>
      }
    </ul>
    @if (total() > rows().length) {
      <button
        type="button"
        class="row all"
        [attr.aria-label]="allSaid()"
        (click)="all.emit()"
      >
        <span class="label" aria-hidden="true">{{ allLabel() }}</span>
        <span class="count" aria-hidden="true">{{ totalText() }}</span>
        <ion-icon name="chevron-forward-outline" aria-hidden="true" />
      </button>
    }
    @if (withoutGreen() > 0) {
      <p class="note">{{ withoutGreenText() }}</p>
    }
  `,
})
export class RoastRowsComponent {
  private readonly machines = inject(RoastingMachineStore).entries;
  private readonly today = inject(AppClock).today;
  private readonly t = appText();
  private readonly language = appLanguage();

  public readonly rows = input.required<readonly RoastRow<BeanEntry>[]>();
  /** All roasts there are; above the rows, "All roasts" follows them. */
  public readonly total = input(0);
  /** The roasts without a green bean weight, counted below the rows. */
  public readonly withoutGreen = input(0);
  /** A row was tapped: the bean it opens. */
  public readonly opened = output<BeanEntry>();
  public readonly all = output<void>();

  private readonly dateFormats = computed(() => ({
    date: this.t('PREPARATION_LIST_DATE'),
    withYear: this.t('PREPARATION_LIST_DATE_YEAR'),
  }));
  private readonly machineNames = computed(
    () =>
      new Map(
        this.machines().map((machine) => [
          machine.config.uuid,
          String(machine.name ?? '').trim(),
        ]),
      ),
  );

  protected readonly shown = computed((): ShownRow[] => {
    const language = this.language();
    const now = moment(this.today());
    const names = this.machineNames();
    return this.rows().map((row) => {
      const at = moment(row.date);
      const day = at.isValid()
        ? dayText(at.unix(), this.dateFormats(), now)
        : { shown: this.t('ROAST_ROW_NO_DATE'), spoken: '' };
      const loss =
        row.loss === null
          ? ''
          : `${numberText(row.loss, language, { max: 1, min: 1 })}\u00a0%`;
      const portions =
        row.portions > 1
          ? this.t(pluralKey('BEAN_CARD_PORTIONS', row.portions, language), {
              count: row.portions,
            })
          : '';
      // A machine deleted or unknown is left out, never "undefined".
      const machine = names.get(row.machine) ?? '';
      const amount = roastAmountText(row, language);
      const pieces = [amount, loss, portions, machine].filter(
        (piece) => !!piece,
      );
      const said = [
        day.spoken || day.shown,
        this.t('ROAST_ROW_AMOUNT_SAID', {
          green: this.grams(row.green),
          roasted: this.grams(row.roasted),
        }),
        loss ? this.t('ROAST_ROW_LOSS_SAID', { loss }) : '',
        portions,
        machine,
      ].filter((part) => !!part);
      return {
        key: row.bean.config?.uuid ?? row.date,
        day: day.shown,
        pieces,
        said: said.join(', '),
        bean: row.bean,
      };
    });
  });

  protected readonly allLabel = computed(() => this.t('GREEN_BEAN_ALL_ROASTS'));
  protected readonly totalText = computed(() =>
    numberText(this.total(), this.language(), { max: 0 }),
  );
  protected readonly allSaid = computed(() =>
    this.t('GREEN_BEAN_ALL_ROASTS_SAID', { count: this.totalText() }),
  );
  protected readonly withoutGreenText = computed(() =>
    this.t(
      pluralKey(
        'GREEN_BEAN_ROASTS_WITHOUT_GREEN',
        this.withoutGreen(),
        this.language(),
      ),
      { count: this.withoutGreen() },
    ),
  );

  public constructor() {
    addIcons({ chevronForwardOutline });
  }

  private grams(value: number | null): string {
    return value === null
      ? this.t('ROAST_ROW_NO_WEIGHT_SAID')
      : `${numberText(value, this.language(), { max: 0 })}\u00a0g`;
  }
}
