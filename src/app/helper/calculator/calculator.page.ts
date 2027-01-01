import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
  viewChildren,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import {
  IonBackButton,
  IonContent,
  IonHeader,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../../components/header/header.component';
import { brewRatio } from '../../../stores/brews/brew-ratio-rules';
import { numberText } from '../../../stores/core/number-text';
import { calculatedHardness } from '../../../stores/waters/water-hardness-rules';
import { SectionCardComponent } from '../../settings/group/section-card.component';
import { WaterWording } from '../../water-section/water/water-wording';

export type CalculatorKind = 'ratio' | 'hardness';

/** The two values a calculator reads, as typed. */
type Entered = readonly [string, string];

/** A line of the result: its name and value as shown, and the line as said. */
export interface CalculatorResult {
  readonly label: string;
  readonly shown: string;
  /** No value yet: the dash is shown. */
  readonly none: boolean;
  readonly said: string;
}

/** A value to enter: its name and its unit as shown and as said. */
interface CalculatorField {
  readonly label: string;
  readonly unit: string;
  readonly unitSaid: string;
}

interface Calculator {
  readonly title: string;
  readonly hint: string;
  readonly fields: readonly [CalculatorField, CalculatorField];
  readonly results: (
    entered: Entered,
    words: WaterWording,
  ) => readonly CalculatorResult[];
}

/** Said once typing rests that long, not after every digit. */
const SAY_AFTER_MS = 1000;

const NONE = '–';

// "g" has no key of its own; translated, a missing key stays as it is.
const GRAMS: Pick<CalculatorField, 'unit' | 'unitSaid'> = {
  unit: 'g',
  unitSaid: 'SETTINGS_STEPPER.UNIT_GRAMS',
};

const MG_L: Pick<CalculatorField, 'unit' | 'unitSaid'> = {
  unit: 'WATER_SECTION.WATER.WATER_UNIT.MG_L',
  unitSaid: 'WATER_UNIT_SAY_MG_L',
};

// Shown name and said name of each line. "as CaCO₃" is said as the total
// hardness: the value says "as calcium carbonate", and a formula is read out
// letter by letter.
const HARDNESS_LABELS = [
  ['PAGE_HELPER_WATER_HARDNESS_GERMAN_HARDNESS'],
  ['PAGE_HELPER_WATER_HARDNESS_TOTAL_HARDNESS'],
  [
    'PAGE_HELPER_WATER_HARDNESS_AS_CACO3',
    'PAGE_HELPER_WATER_HARDNESS_TOTAL_HARDNESS',
  ],
] as const;

const CALCULATORS: Readonly<Record<CalculatorKind, Calculator>> = {
  ratio: {
    title: 'PAGE_HELPER_BREW_RATIO',
    hint: 'PAGE_HELPER_BREW_RATIO_HINT',
    fields: [
      { label: 'PAGE_HELPER_BREW_RATIO_COFFEE_WEIGHT', ...GRAMS },
      { label: 'PAGE_HELPER_BREW_RATIO_WATER_WEIGHT', ...GRAMS },
    ],
    results: ([coffee, water], words) => {
      const ratio = brewRatio(coffee, water, words.language());
      const value =
        ratio === undefined
          ? undefined
          : numberText(ratio, words.language(), { max: 1 });
      const label = words.t('PAGE_HELPER_BREW_RATIO_CALCULATED');
      const said =
        value === undefined
          ? words.t('WATER_NO_VALUE')
          : words.t('PAGE_HELPER_BREW_RATIO_SAY', { ratio: value });
      return [
        {
          label,
          shown: value === undefined ? NONE : `1:${value}`,
          none: value === undefined,
          said: `${label}, ${said}`,
        },
      ];
    },
  },
  hardness: {
    title: 'PAGE_HELPER_WATER_HARDNESS',
    hint: 'PAGE_HELPER_WATER_HARDNESS_HINT',
    fields: [
      { label: 'WATER_SECTION.WATER.CALCIUM', ...MG_L },
      { label: 'WATER_SECTION.WATER.MAGNESIUM', ...MG_L },
    ],
    results: ([calcium, magnesium], words) => {
      const amounts = calculatedHardness(calcium, magnesium, words.language());
      return HARDNESS_LABELS.map(([label, saidLabel = label], index) => {
        const amount = amounts?.[index];
        const said = amount
          ? words.amountSaid(amount)
          : words.t('WATER_NO_VALUE');
        return {
          label: words.t(label),
          shown: amount ? words.amount(amount) : NONE,
          none: !amount,
          said: `${words.t(saidLabel)}, ${said}`,
        };
      });
    },
  },
};

/**
 * A calculator of the profile: two values with their units, the
 * result below them, which follows the typing, and a sentence on where the
 * values come from. The route says which calculator (`data.kind`).
 */
@Component({
  selector: 'app-calculator',
  templateUrl: './calculator.page.html',
  styleUrl: './calculator.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    HeaderComponent,
    SectionCardComponent,
    IonHeader,
    IonBackButton,
    IonContent,
    IonInput,
    IonList,
    IonItem,
    IonLabel,
  ],
})
export class CalculatorPage {
  private readonly words = inject(WaterWording);
  private readonly inputs = viewChildren(IonInput);

  protected readonly calculator =
    CALCULATORS[
      (inject(ActivatedRoute).snapshot.data['kind'] as CalculatorKind) ??
        'ratio'
    ];

  /** What the fields hold; they start empty. */
  public readonly entered = signal<Entered>(['', '']);
  /** What was entered when typing last rested; the screen reader says that. */
  private readonly settled = signal<Entered>(['', '']);
  private timer: ReturnType<typeof setTimeout> | undefined;

  protected readonly fields = computed(() =>
    this.calculator.fields.map((field, index) => {
      const label = this.words.t(field.label);
      return {
        id: `calculator-${index}`,
        label,
        unit: this.words.t(field.unit),
        said: `${label}, ${this.words.t(field.unitSaid)}`,
      };
    }),
  );

  protected readonly results = computed(() =>
    this.calculator.results(this.entered(), this.words),
  );

  /** "German hardness, 3.5 degrees of German hardness" for each line. */
  protected readonly heard = computed(() =>
    this.calculator
      .results(this.settled(), this.words)
      .map((result) => result.said),
  );

  public constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  protected type(index: number, value: string | null | undefined): void {
    this.entered.update((entered) => {
      const next: [string, string] = [...entered];
      next[index] = value ?? '';
      return next;
    });
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.settle(), SAY_AFTER_MS);
  }

  /** Lets the result be said now: typing rested or the field was left. */
  protected settle(): void {
    clearTimeout(this.timer);
    this.settled.set(this.entered());
  }

  /** Enter moves on to the next field ("next"), and closes the keyboard after the last ("done"). */
  protected async next(index: number): Promise<void> {
    const inputs = this.inputs();
    const following = inputs[index + 1];
    if (following) {
      await following.setFocus();
    } else {
      (await inputs[index].getInputElement()).blur();
    }
  }
}
