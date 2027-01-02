import { CardRating } from '../../../components/ui/card-marks/card-marks.component';
import { CardValue } from '../../../components/ui/card-values/card-values.component';
import { AppText } from '../../../interfaces/i18n/appText';
import type { ValueFigure } from '../../../interfaces/i18n/sentence';
import { BeanRemaining } from '../../../stores/beans/bean-card-rules';
import { BEAN_DETAIL_ICONS } from '../../../stores/beans/bean-detail-rules';
import { BeanCardKey } from '../../../stores/beans/bean-field-rows-rules';
import { PackState } from '../../../stores/beans/pack-card-rules';
import { CardLevel } from '../../../stores/core/card-level-rules';
import { numberText, positiveDecimal } from '../../../stores/core/number-text';
import { pluralKey } from '../../../stores/core/plural-key';
import {
  figureText,
  ratingText,
  ValueText,
} from '../../../stores/core/value-text';
import { spokenName } from '../../../stores/preparations/preparation-card-rules';
import { ratingDisplay } from '../../../stores/settings/settings-view-rules';

/** What is left of a bag as its card and the head of its details show it. */
export interface BeanRestLine {
  /** The share that is left (`beanRemaining`); none without a weight or for several portions. */
  readonly share?: number;
  /** The grams of each portion of a bag, a piece of the bar for each. */
  readonly parts?: readonly number[];
  /** A quarter or less left: the bar turns red. */
  readonly low: boolean;
  /** "213 g", "0 g", "3 Portionen"; '' where there is only a note. */
  readonly strong: string;
  /** Where that is an amount: its number and unit. */
  readonly figure?: ValueFigure;
  /** "von 250 g", "in 3 Portionen", "Gewicht nicht erfasst". */
  readonly quiet: string;
  /** "fast leer", "leer" or "angebrochen" behind it, in compact "leer" alone. */
  readonly note?: string;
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
  /** Compact: only what is left, not of how much. */
  readonly compact: boolean;
  /** The grams left of each portion of a bag, undefined without a weight; one portion is a bag of its own. */
  readonly portions?: readonly (number | undefined)[];
  /** The brews the rest is enough for (`beanBrewsLeft`), in the details. */
  readonly brewsLeft?: number;
  /** A frozen bean or bag. */
  readonly frozen?: boolean;
  /** The first of several bags of one coffee: how far it is used, and whether the others are empty too. */
  readonly pack?: { readonly state?: PackState; readonly last: boolean };
  /** An archived bag: its portions are only counted. */
  readonly archived?: boolean;
  readonly language: string;
  readonly t: AppText;
}

/**
 * The portions of a bag: what is left of them all, "180 g in 3 Portionen", and a piece of
 * the bar for each; "0 g in 3 Portionen · leer" once used up; "3 Portionen" where none has
 * a weight, and of archived ones, whose rest no longer counts.
 */
function portionsRestLine(
  input: BeanRestInput,
  portions: readonly (number | undefined)[],
): BeanRestLine {
  const { language, t } = input;
  const count = portions.length;
  const weighed = portions.filter((portion) => portion !== undefined);
  if (input.archived || weighed.length === 0) {
    const counted = t(pluralKey('BEAN_CARD_PORTIONS', count, language), {
      count,
    });
    return { low: false, strong: counted, quiet: '', spoken: counted };
  }
  const grams =
    Math.round(weighed.reduce((sum, portion) => sum + portion, 0) * 10) / 10;
  const shown = t(pluralKey('BEAN_PACK_IN_PORTIONS', count, language), {
    grams: figureText(numberText(grams, language, { max: 1 }), 'g').shown,
    count,
  });
  const line = ledByAmount(shown, grams, language);
  if (grams === 0) {
    return {
      ...(input.compact ? {} : { share: 0 }),
      low: true,
      ...emptyLine(line, input),
      spoken: t(
        pluralKey('BEAN_PACK_EMPTY_PORTIONS_SCREEN_READER', count, language),
        { count },
      ),
    };
  }
  return {
    low: false,
    parts: weighed,
    ...line,
    quiet: input.compact ? '' : line.quiet,
    spoken: t(
      pluralKey('BEAN_PACK_IN_PORTIONS_SCREEN_READER', count, language),
      { portionGrams: numberText(grams, language, { max: 1 }), count },
    ),
  };
}

/**
 * The rest of a bag as its card shows it: "213 g von 250 g" over its bar, "fast leer" or
 * "leer" behind it in words, a frozen one with the bar in the colour of ice; the portions of
 * a bag with their sum; and "Gewicht nicht erfasst" for a bean without a weight.
 */
export function beanRestLine(input: BeanRestInput): BeanRestLine {
  const line =
    (input.portions?.length ?? 0) > 1
      ? portionsRestLine(input, input.portions)
      : restLine(input);
  return input.frozen ? { ...line, frozen: true } : line;
}

/** How the rest of a bag is said: nearly empty, as one of several bags with its state, or as it is. */
function restSaid(low: boolean, state: PackState | undefined): string {
  if (low) {
    return 'BEAN_CARD_REST_LOW_SCREEN_READER';
  }
  return state === 'opened'
    ? 'BEAN_PACK_OPENED_REST_SCREEN_READER'
    : state === 'full'
      ? 'BEAN_PACK_FULL_REST_SCREEN_READER'
      : 'BEAN_CARD_REST_SCREEN_READER';
}

/** "fast leer", or of one of several bags "angebrochen" or "voll"; '' in compact. */
function restNote(low: boolean, { compact, pack, t }: BeanRestInput): string {
  const key = low
    ? 'BEAN_REST_LOW'
    : pack?.state === 'opened'
      ? 'BEAN_PACK_OPENED'
      : pack?.state === 'full'
        ? 'BEAN_PACK_FULL'
        : undefined;
  return key && !compact ? t(key) : '';
}

function missingLine(input: BeanRestInput): BeanRestLine {
  const missing = input.t('BEAN_CARD_NO_WEIGHT');
  const note = restNote(false, input);
  return {
    low: false,
    strong: '',
    quiet: missing,
    ...(note ? { note } : {}),
    // Of one of several bags only its state, as what was not recorded is not said.
    spoken: input.pack
      ? restNote(false, { ...input, compact: false })
      : missing,
  };
}

function restLine(input: BeanRestInput): BeanRestLine {
  const { remaining, pack, language, t } = input;
  if (remaining.level === undefined) {
    return missingLine(input);
  }
  const number = (grams: number) => numberText(grams, language, { max: 1 });
  const grams = number(remaining.grams);
  const bag = number(Number(input.weight));
  const line = {
    share: remaining.share,
    // With another bag at hand a nearly empty one is no warning.
    low: remaining.low && pack?.last !== false,
    ...ledByAmount(
      t('VALUE_REST', { rest: grams, weight: bag }),
      remaining.grams,
      language,
    ),
  };
  if (remaining.level === 0) {
    return {
      ...line,
      ...emptyLine(line, input),
      spoken: t('BEAN_CARD_REST_EMPTY_SCREEN_READER', { bagGrams: bag }),
    };
  }
  // "Almost empty" already says that it is not enough for a brew.
  const side =
    remaining.low && input.brewsLeft < 1
      ? ''
      : enoughFor(input.brewsLeft, language, t);
  const note = restNote(line.low, input);
  return {
    ...line,
    ...(input.compact ? { quiet: '' } : {}),
    ...(note ? { note } : {}),
    spoken: spokenName([
      t(restSaid(line.low, pack?.state), { restGrams: grams, bagGrams: bag }),
      side,
    ]),
    ...(side ? { side } : {}),
  };
}

type RestWords = Pick<BeanRestLine, 'strong' | 'figure' | 'quiet' | 'note'>;

/** "0 g von 250 g · leer", in compact "leer" alone. */
function emptyLine(
  line: RestWords,
  { compact, t }: Pick<BeanRestInput, 'compact' | 't'>,
): RestWords {
  const empty = t('VALUE_REST_EMPTY');
  return compact
    ? { strong: empty, figure: undefined, quiet: '' }
    : { ...line, note: empty };
}

/** The rest as an amount that stands out where the translation starts with it. */
function ledByAmount(
  shown: string,
  grams: number,
  language: string,
): Pick<BeanRestLine, 'strong' | 'figure' | 'quiet'> {
  const amount = figureText(numberText(grams, language, { max: 1 }), 'g');
  return shown.startsWith(amount.shown)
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

/** The scale that beans are rated on. */
export interface RatingScale {
  readonly max: number;
  readonly steps: number;
}

/**
 * The rating of a bean as its card and the head of its details show it: five stars filled
 * to it with the number, on another scale or above it the number alone. Older data hold it
 * as text. Undefined where the bean is not rated.
 */
export function beanRating(
  stored: unknown,
  { max, steps }: RatingScale,
  language: string,
  t: AppText,
): (ValueText & Pick<CardRating, 'stars'>) | undefined {
  const rating = positiveDecimal(stored);
  const { empty, over, stars, number } = ratingDisplay(
    rating,
    max,
    steps,
    language,
  );
  if (empty) {
    return undefined;
  }
  return {
    ...ratingText(rating, max, steps, language, t),
    ...(stars && !over ? { stars: { share: rating / max, number } } : {}),
  };
}

/** A value of the bean card as a cell, and as it is said. */
export interface BeanCardCell extends CardValue {
  readonly spoken: string;
}

/** Values of one subject in the detailed view, under their name. */
export interface BeanValueGroup {
  readonly id: string;
  /** The key of its name. */
  readonly name: string;
  readonly icon: string;
  readonly cells: readonly BeanCardCell[];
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
  /** The value of a key; its texts are empty where the bean has none. */
  readonly value: (key: BeanCardKey) => BeanCardCell;
  /** Roast date, day of freezing, brews and last use, which an open card adds. */
  readonly facts: readonly BeanCardCell[];
}

/** Where the values of a bean card in a view stand. */
export interface BeanCardView {
  /** The rating at the end of the line below the name. */
  readonly rating?: BeanCardCell;
  /** The values in that line: roaster and roast category. */
  readonly inLine: ReadonlySet<BeanCardKey>;
  /** The rest of the bag. */
  readonly rest: boolean;
  /** The other values of the closed card in one quiet line. */
  readonly quiet: readonly BeanCardCell[];
  /** In detailed, those values by subject instead. */
  readonly groups: readonly BeanValueGroup[];
  /** The cells an open card adds. */
  readonly more: readonly BeanCardCell[];
}

const IN_LINE: readonly BeanCardKey[] = ['roaster', 'bean_roasting_type'];
/** The values with a place of their own on the closed card. */
const PLACED: readonly BeanCardKey[] = [
  ...IN_LINE,
  'rating',
  'weight',
  'roastingDate',
];

const AROMAS: readonly BeanCardKey[] = ['aromatics', 'cupped_flavor'];
/** The subjects of the detailed view with their values; what is in none is the origin. */
const SUBJECTS: readonly {
  readonly id: string;
  readonly name: string;
  readonly icon: string;
  readonly keys?: readonly BeanCardKey[];
}[] = [
  {
    id: 'freshness',
    name: 'BEAN_DETAIL_GROUP_FRESHNESS',
    icon: BEAN_DETAIL_ICONS.freshness,
    keys: ['bestDate', 'openDate', 'buyDate'],
  },
  {
    id: 'roast',
    name: 'BEAN_DETAIL_GROUP_ROAST',
    icon: BEAN_DETAIL_ICONS.roast,
    keys: ['roast', 'roast_range', 'beanMix'],
  },
  {
    id: 'tasting',
    name: 'BEAN_CARD_GROUP_AROMAS',
    icon: BEAN_DETAIL_ICONS.tasting,
    keys: [...AROMAS, 'cupping_points'],
  },
  {
    id: 'origin',
    name: 'BEAN_DETAIL_GROUP_ORIGIN',
    icon: BEAN_DETAIL_ICONS.origin,
  },
  {
    id: 'purchase',
    name: 'BEAN_DETAIL_GROUP_PURCHASE',
    icon: BEAN_DETAIL_ICONS.purchase,
    keys: [
      'cost',
      'url',
      'ean_article_number',
      'purchasing_price',
      'fob_price',
    ],
  },
];

function bySubject(cells: readonly BeanCardCell[]): BeanValueGroup[] {
  const grouped = SUBJECTS.flatMap(({ keys }) => keys ?? []) as string[];
  return SUBJECTS.map(({ id, name, icon, keys }) => {
    const own = cells.filter((cell) =>
      keys
        ? (keys as readonly string[]).includes(cell.key)
        : !grouped.includes(cell.key),
    );
    // A score alone is no aroma.
    const scored =
      id === 'tasting' &&
      !own.some((cell) => (AROMAS as readonly string[]).includes(cell.key));
    return {
      id,
      name: scored ? 'POPOVER_BREWS_OPTION_CUPPING' : name,
      icon,
      cells: own,
    };
  }).filter((group) => group.cells.length > 0);
}

/**
 * The card of a bean in `level`: the roaster and the roast category below the name, the
 * rating beside them, the rest of the bag with its age, and the other values in the order of
 * the card in one quiet line, in detailed by subject. A value the bean lacks is left out.
 * Open, the further values come first, led by the rating, so that nothing above them moves,
 * then the `facts`.
 */
export function beanCardView(input: BeanCardViewInput): BeanCardView {
  const { level, keys, expanded } = input;
  const filled = (key: BeanCardKey) => input.value(key).shown !== '';
  const cells = keys.short
    .filter((key) => !PLACED.includes(key) && filled(key))
    .map((key) => input.value(key));
  const more = keys.more.filter(filled);
  const further = [
    ...more.filter((key) => key === 'rating'),
    ...more.filter((key) => key !== 'rating'),
  ].map((key) => input.value(key));
  const detailed = level === 'detailed';
  return {
    rating:
      keys.short.includes('rating') && filled('rating')
        ? input.value('rating')
        : undefined,
    inLine: new Set(keys.short.filter((key) => IN_LINE.includes(key))),
    rest: keys.short.includes('weight'),
    quiet: detailed ? [] : cells,
    groups: detailed ? bySubject(cells) : [],
    more: expanded ? [...further, ...input.facts] : [],
  };
}
