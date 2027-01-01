import { CardValue } from '../../../components/ui/card-values/card-values.component';
import { AppText } from '../../../interfaces/i18n/appText';
import type { ValueFigure } from '../../../interfaces/i18n/sentence';
import {
  BeanRemaining,
  ORIGIN_KEYS,
} from '../../../stores/beans/bean-card-rules';
import { BeanCardKey } from '../../../stores/beans/bean-field-rows-rules';
import { CardLevel } from '../../../stores/core/card-level-rules';
import { numberText } from '../../../stores/core/number-text';
import { pluralKey } from '../../../stores/core/plural-key';
import {
  amountText,
  amountValue,
  noteCells,
  restText,
} from '../../../stores/core/value-text';
import { spokenName } from '../../../stores/preparations/preparation-card-rules';

/** The line of the rest of a bag below the head of a bean card. */
export interface BeanRestLine {
  /**
   * The share that is left (`beanRemaining`); none for a bean without a weight or a
   * bag of several portions.
   */
  readonly share?: number;
  /** A quarter or less left: the line turns red. */
  readonly low: boolean;
  /** The line counts portions ("3 Portionen · 180 g"), never a missing weight. */
  readonly portions: boolean;
  /** "213 g", "leer", "3 Portionen"; '' where there is only a note. */
  readonly strong: string;
  /** Where that is an amount: its number and unit. */
  readonly figure?: ValueFigure;
  /** "von 250 g", "Beutel 250 g", "180 g", "Gewicht nicht erfasst". */
  readonly quiet: string;
  /** A dot between the two: "leer · Beutel 250 g". */
  readonly dot: boolean;
  /** "Rest 213 von 250 Gramm". */
  readonly spoken: string;
  /** "reicht für 11 Brühungen" at the end, in the details. */
  readonly side?: string;
  /** Frozen: the bar in the colour of ice. */
  readonly frozen?: true;
}

/** What the rest line of a bean is worked out from. */
export interface BeanRestInput {
  readonly weight: number;
  readonly remaining: BeanRemaining;
  /** Compact: an empty bag says only that it is empty. */
  readonly compact: boolean;
  /**
   * The portions of a bag, frozen or not, and their grams; one frozen
   * portion shows the segments of its `remaining` as well.
   */
  readonly portions?: { readonly count: number; readonly grams: number };
  /** The brews the rest is enough for (`beanBrewsLeft`), in the details. */
  readonly brewsLeft?: number;
  /**
   * A frozen bean or bag; a bean frozen on its own shows only what is left of it,
   * without a bar.
   */
  readonly frozen?: boolean;
  readonly language: string;
  readonly t: AppText;
}

function gramsSaid(grams: number, language: string, t: AppText): string {
  return t(pluralKey('STATISTIC_QTY_GRAMS', grams, language), {
    count: numberText(grams, language, { max: 1 }),
  });
}

/**
 * The portions of a bag and their grams; one frozen portion with the
 * segments of what is left of it. A bag of several has none: each portion
 * is used on its own, so one bar for their sum would not say what is left
 * of any of them.
 */
function portionsRestLine(
  input: BeanRestInput,
  portions: { readonly count: number; readonly grams: number },
): BeanRestLine {
  const { remaining, language, t } = input;
  const count = t(pluralKey('BEAN_CARD_PORTIONS', portions.count, language), {
    count: portions.count,
  });
  const grams = portions.grams;
  const bar =
    portions.count === 1 && remaining.level !== undefined
      ? { share: remaining.share, low: remaining.low }
      : { low: false };
  return {
    ...bar,
    portions: true,
    strong: count,
    quiet: amountText(grams, 'g', language, 1),
    dot: grams > 0,
    spoken: spokenName([
      count,
      grams > 0 ? gramsSaid(grams, language, t) : undefined,
    ]),
  };
}

/**
 * The rest of a bag as its card shows it: the bar and "213 g von
 * 250 g", "leer · Beutel 250 g" for an empty bag, the portions and grams of
 * a frozen bag, and "Gewicht nicht erfasst" for a bean without a weight;
 * said after "Rest".
 */
export function beanRestLine(input: BeanRestInput): BeanRestLine {
  if (!input.frozen) {
    return restLine(input);
  }
  const line = input.portions ? restLine(input) : frozenRestLine(input);
  return { ...line, frozen: true };
}

/**
 * A bean frozen on its own: "200 g", "leer · Beutel 250 g" or the missing
 * weight; it waits in the freezer, so no segments.
 */
function frozenRestLine(input: BeanRestInput): BeanRestLine {
  const { remaining, language, t } = input;
  const plain = { low: false, portions: false, dot: false };
  if (remaining.level === undefined) {
    const missing = t('BEAN_CARD_NO_WEIGHT');
    return { ...plain, strong: '', quiet: missing, spoken: missing };
  }
  const label = t('BEAN_CARD_REST');
  if (remaining.level === 0) {
    const empty = restLine({ ...input, compact: false });
    return { ...empty, share: undefined, low: false };
  }
  return {
    ...plain,
    strong: amountText(remaining.grams, 'g', language, 1),
    figure: amountValue(remaining.grams, 'g', language, 1)?.figure,
    quiet: '',
    spoken: `${label} ${gramsSaid(remaining.grams, language, t)}`,
  };
}

function restLine(input: BeanRestInput): BeanRestLine {
  const { remaining, language, t } = input;
  const plain = { low: false, portions: false, dot: false };
  // A bean frozen on its own reads as any bag once it is empty or has no weight.
  const single =
    input.portions?.count === 1 &&
    (remaining.level === 0 || remaining.level === undefined);
  if (input.portions && !single) {
    return portionsRestLine(input, input.portions);
  }
  const rest = restText(remaining.grams, input.weight, language, t);
  if (!rest || remaining.level === undefined) {
    const missing = t('BEAN_CARD_NO_WEIGHT');
    return { ...plain, strong: '', quiet: missing, spoken: missing };
  }
  const label = t('BEAN_CARD_REST');
  const line = { ...plain, share: remaining.share, low: remaining.low };
  if (remaining.level === 0) {
    const bag = input.compact
      ? ''
      : t('BEAN_CARD_BAG', {
          weight: amountText(input.weight, 'g', language, 1),
        });
    const bagSaid = input.compact
      ? ''
      : t('BEAN_CARD_BAG', { weight: gramsSaid(input.weight, language, t) });
    return {
      ...line,
      strong: rest.shown,
      quiet: bag,
      dot: !!bag,
      spoken: spokenName([`${label} ${rest.spoken}`, bagSaid]),
    };
  }
  const side = enoughFor(input.brewsLeft, language, t);
  return {
    ...line,
    ...ledByAmount(rest.shown, remaining.grams, language),
    spoken: spokenName([`${label} ${rest.spoken}`, side]),
    ...(side ? { side } : {}),
  };
}

/** The rest as an amount that stands out where the translation starts with it. */
function ledByAmount(
  shown: string,
  grams: number,
  language: string,
): Pick<BeanRestLine, 'strong' | 'figure' | 'quiet'> {
  const amount = amountValue(grams, 'g', language, 1);
  return amount && shown.startsWith(amount.shown)
    ? {
        strong: amount.shown,
        figure: amount.figure,
        quiet: shown.slice(amount.shown.length).trim(),
      }
    : { strong: shown, quiet: '' };
}

/** "reicht für 11 Brühungen", "reicht für keine ganze Brühung"; '' unknown. */
function enoughFor(
  brews: number | undefined,
  language: string,
  t: AppText,
): string {
  if (brews === undefined) {
    return '';
  }
  return brews < 1
    ? t('BEAN_REST_ENOUGH_FOR_NONE')
    : t(pluralKey('BEAN_REST_ENOUGH_FOR', brews, language), {
        count: numberText(brews, language, { max: 0 }),
      });
}

/** A value of the bean card as a cell, and as it is said. */
export interface BeanCardCell extends CardValue {
  readonly spoken: string;
}

/** What a view of the bean card is built from. */
export interface BeanCardViewInput {
  readonly level: CardLevel;
  readonly expanded: boolean;
  /** The values of the view, closed and open below (`beanLevelKeys`). */
  readonly keys: {
    readonly short: readonly BeanCardKey[];
    readonly more: readonly BeanCardKey[];
  };
  /** Every value chosen for the closed card, also those the bean lacks: they give the columns. */
  readonly chosen: readonly BeanCardKey[];
  /** The value of a key; its texts are empty where the bean has none. */
  readonly value: (key: BeanCardKey) => BeanCardCell;
  /** "Herkunft": the whole origin as one cell. */
  readonly origin: () => BeanCardCell;
  /** Roast date, brews and last use, which an open card adds. */
  readonly facts: readonly BeanCardCell[];
  /** The note, where the card shows it; '' for none. */
  readonly note: string;
  readonly t: AppText;
}

/** Where the values of a bean card in a view stand. */
export interface BeanCardView {
  /** "★ 4,5" at the end of the head; the rating takes no cell. */
  readonly rating?: BeanCardCell;
  /** The values in the line below the name: roaster, roast type, country. */
  readonly inLine: ReadonlySet<BeanCardKey>;
  /** The rest of the bag below the head. */
  readonly rest: boolean;
  /** The age in the line below the name, "26 Tage alt" (compact). */
  readonly ageInLine: boolean;
  /** The cells of the closed card. */
  readonly cells: readonly CardValue[];
  /** The cells an open card adds. */
  readonly more: readonly CardValue[];
}

const IN_LINE: readonly BeanCardKey[] = ['roaster', 'roast', 'country'];

/**
 * The cells of `keys`. Where open or detailed show a value of the origin
 * (`!apart`), the whole origin is one cell "Herkunft" over the width, after
 * the short values and before the other long ones; compact and standard
 * keep each value at its place.
 */
function withOrigin(
  keys: readonly BeanCardKey[],
  input: BeanCardViewInput,
  apart: boolean,
): BeanCardCell[] {
  const cells = keys
    .filter((key) => apart || !ORIGIN_KEYS.includes(key))
    .map((key) => input.value(key));
  const joined =
    !apart && keys.some((key) => ORIGIN_KEYS.includes(key))
      ? input.origin()
      : undefined;
  if (!joined?.shown) {
    return cells;
  }
  return [
    ...cells.filter((cell) => !cell.wide),
    joined,
    ...cells.filter((cell) => cell.wide),
  ];
}

/**
 * The card of a bean in `level`: name, the facts of the bean with roaster,
 * roast type and country below it (in detailed the roast type has a cell),
 * the rating in the head and the rest of the bag below it. Compact shows the
 * age in the line below the name, standard and detailed as a cell with the
 * other values. A value the bean lacks is left out.
 * Open, the further values come first, then roast date (compact only, as
 * standard shows the age), brews and last use, the long texts last. The
 * note stands only in detailed, in two lines.
 */
export function beanCardView(input: BeanCardViewInput): BeanCardView {
  const { level, keys, expanded, t } = input;
  const filled = (key: BeanCardKey) => input.value(key).shown !== '';
  const belowName = (key: BeanCardKey) =>
    IN_LINE.includes(key) && (level !== 'detailed' || key === 'roaster');
  const inLine = new Set(keys.short.filter(belowName));
  const ageInLine = level === 'compact' && keys.short.includes('roastingDate');
  const ratingShown =
    (keys.short.includes('rating') ||
      (expanded && keys.more.includes('rating'))) &&
    filled('rating');
  const placed = (key: BeanCardKey) =>
    key === 'rating' ||
    belowName(key) ||
    key === 'weight' ||
    (ageInLine && key === 'roastingDate');
  const apart = level !== 'detailed';
  // Each value in the column it has on every card of the list, whatever a bean lacks.
  const columns = input.chosen.filter(
    (key) => !placed(key) && !input.value(key).wide,
  );
  const cells = withOrigin(
    keys.short.filter((key) => !placed(key) && filled(key)),
    input,
    apart,
  ).map((cell) => {
    const column = apart ? columns.findIndex((key) => key === cell.key) : -1;
    return column < 0 ? cell : { ...cell, column };
  });
  const notes = noteCells(input.note, t('NOTES'), level === 'detailed');
  const further = withOrigin(
    keys.more.filter((key) => key !== 'rating' && filled(key)),
    input,
    false,
  );
  const opened = [
    ...further.filter((cell) => !cell.wide),
    ...input.facts.filter(
      (fact) => level === 'compact' || fact.key !== 'roastDate',
    ),
    ...further.filter((cell) => cell.wide),
  ];
  return {
    rating: ratingShown ? input.value('rating') : undefined,
    inLine,
    rest: keys.short.includes('weight'),
    ageInLine,
    cells: [...cells, ...(level === 'detailed' ? notes : [])],
    more: expanded ? opened : [],
  };
}
