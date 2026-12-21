import type { CardSignIcon } from '../../components/ui/card-marks/card-marks.component';
import { ROASTS_ENUM } from '../../enums/beans/roasts';
import { IBean } from '../../interfaces/bean/iBean';
import { IBeanInformation } from '../../interfaces/bean/iBeanInformation';
import { CardLevel, cardLevelKeys } from '../core/card-level-rules';
import { DeepReadonly } from '../core/read-only';
import { StoredFlavor } from '../cupping/cupping-rules';
import {
  BeanCardKey,
  beanCardLabel,
  BeanCardSettings,
  beanCardSource,
} from './bean-field-rows-rules';
import { isFrozen, isSelfRoasted, roastShownAs } from './bean-rules';

/** Shown instead of the roaster of a bean roasted from own green beans. */
export const SELF_ROASTED_KEY = 'A11Y.SELF_ROASTED';
export const THAWED_KEY = 'BEAN_CARD_THAWED';
/** "Decaffeinated" where the line below the name is tight. */
export const DECAF_SHORT_KEY = 'BEAN_CARD_DECAF_SHORT';

/**
 * A part of a line of the card: a translation key, with a shorter one for a
 * tight line, or a stored text.
 */
export type Part =
  { readonly key: string; readonly short?: string } | { readonly text: string };

/** The rest of a bag in quarters: 0 empty, 4 not yet opened, undefined unknown. */
export type RemainingLevel = 0 | 1 | 2 | 3 | 4;

export interface BeanRemaining {
  readonly level: RemainingLevel | undefined;
  /**
   * How full each of the four segments of the bar is, 0–1 from the first:
   * 232 g of 250 g fill three and 71 % of the fourth. None without a weight.
   */
  readonly fills: readonly number[];
  /** Grams left, never below 0. */
  readonly grams: number;
  /** A quarter of the bag or less left: the bar turns red. */
  readonly low: boolean;
}

/** The share of the bag at or below which it is nearly empty. */
const LOW_SHARE = 0.25;

const SEGMENTS = [0, 1, 2, 3] as const;
/** The least part of the first segment a rest fills. */
const MIN_FILL = 0.1;

/**
 * What is left of the bag of `bean` after the `grams` of its brews. The
 * four segments fill in proportion to the rest, each a quarter of the bag;
 * any rest fills at least a tenth of the first. `level` rounds it to the
 * nearest quarter, where only a bag not yet opened is 4 and any rest at
 * least 1, so only an empty bag is 0. A bean without a weight has no bar.
 */
export function beanRemaining(
  bean: { readonly weight: number },
  usage: { readonly grams: number },
): BeanRemaining {
  const weight = bean.weight;
  if (!(weight > 0) || !Number.isFinite(weight)) {
    return { level: undefined, fills: [], grams: 0, low: false };
  }
  // To a tenth of a gram, as it is shown: a sum of doses in floating point
  // leaves a trace of a gram in a bag that is empty.
  const grams = Math.max(0, Math.round((weight - usage.grams) * 10) / 10);
  const share = Math.min(1, grams / weight);
  let level: RemainingLevel;
  if (grams === 0) {
    level = 0;
  } else if (grams >= weight) {
    level = 4;
  } else {
    level = Math.min(3, Math.max(1, Math.round(share * 4))) as RemainingLevel;
  }
  const fills = SEGMENTS.map((index) => {
    const fill = Math.min(1, Math.max(0, share * 4 - index));
    // A sliver for any rest, so that only an empty bag reads as empty.
    const shown = index === 0 && grams > 0 ? Math.max(fill, MIN_FILL) : fill;
    return Math.round(shown * 100) / 100;
  });
  return { level, fills, grams, low: share <= LOW_SHARE };
}

/**
 * The whole brews `grams` left of a bag are enough for at the mean dose of
 * the brews of the bean so far; undefined without a rest or a dose.
 */
export function beanBrewsLeft(
  grams: number,
  usage: { readonly brews: number; readonly grams: number },
): number | undefined {
  const dose = usage.brews > 0 ? usage.grams / usage.brews : 0;
  // A trace of floating point must not cost a whole brew (0.3 / 0.1).
  return grams > 0 && dose > 0 ? Math.floor(grams / dose + 1e-9) : undefined;
}

/**
 * The frozen portions of one bag: how many, and the grams left of them all;
 * a portion without a weight counts no grams.
 */
export function portionsRest<T extends { readonly weight: number }>(
  portions: readonly T[],
  used: (portion: T) => number,
): { count: number; grams: number } {
  return {
    count: portions.length,
    grams:
      Math.round(
        portions.reduce(
          (sum, portion) =>
            sum + beanRemaining(portion, { grams: used(portion) }).grams,
          0,
        ) * 10,
      ) / 10,
  };
}

type SublineFields = Pick<
  DeepReadonly<IBean>,
  | 'roaster'
  | 'frozenDate'
  | 'unfrozenDate'
  | 'frozenId'
  | 'decaffeinated'
  | 'roast'
  | 'roast_custom'
> & {
  readonly bean_roast_information?: { readonly bean_uuid?: string };
  readonly bean_information?: readonly Partial<IBeanInformation>[];
};

type Origin = keyof IBeanInformation;

/** Each stored value `key` of the origins once, in their order. */
function originValues(
  bean: { readonly bean_information?: readonly Partial<IBeanInformation>[] },
  key: Origin,
): string {
  const values = (bean.bean_information ?? []).map((origin) =>
    String(origin[key] ?? '').trim(),
  );
  return [
    ...new Set(values.filter((value) => value !== '' && value !== '0')),
  ].join(', ');
}

function roasterPart(bean: SublineFields): Part | undefined {
  if (isSelfRoasted(bean)) {
    return { key: SELF_ROASTED_KEY };
  }
  return bean.roaster ? { text: bean.roaster } : undefined;
}

/** A sign at the end of the head of a bean card or detail: its icon and name. */
export interface BeanSign {
  readonly icon: CardSignIcon;
  readonly key: string;
}

/**
 * The signs of a bean in the head of its card and its details: a snowflake
 * while it is frozen, a flame for one roasted from own green beans.
 */
export function beanSigns(
  bean: Pick<SublineFields, 'frozenDate' | 'unfrozenDate'> & {
    readonly bean_roast_information?: { readonly bean_uuid?: string };
  },
): BeanSign[] {
  return [
    ...(isFrozen(bean)
      ? [{ icon: 'snow-outline' as const, key: 'FROZEN_BEANS' }]
      : []),
    ...(isSelfRoasted(bean)
      ? [{ icon: 'flame-outline' as const, key: SELF_ROASTED_KEY }]
      : []),
  ];
}

/** The line below the name: facts that are never cut, then the others. */
export interface BeanSubline {
  readonly facts: readonly Part[];
  readonly others: readonly Part[];
}

/**
 * The line below the name. First the facts of the bean, which are never
 * cut: frozen with its frozen id, or thawed and decaffeinated. Then roaster,
 * or "Self-roasted", the roast type unless it has a cell (`typeInLine`) and
 * the countries once each, as far as the card `shown`s them; a frozen bag
 * names only its roast type.
 */
export function beanSubline(
  bean: SublineFields,
  shown: ReadonlySet<BeanCardKey>,
  typeInLine: boolean,
): BeanSubline {
  const type = typeInLine && shown.has('roast') ? roastValue(bean) : undefined;
  const typePart = type && 'text' in type ? [type] : [];
  if (isFrozen(bean)) {
    return {
      facts: [
        { key: 'FROZEN_BEANS' },
        ...(bean.frozenId ? [{ text: bean.frozenId }] : []),
      ],
      others: typePart,
    };
  }
  const roaster = shown.has('roaster') ? roasterPart(bean) : undefined;
  const countries = shown.has('country') ? originValues(bean, 'country') : '';
  return {
    facts: [
      // A thawed bag keeps its frozen id, so it is still found by the label.
      ...(bean.frozenDate && bean.unfrozenDate
        ? [
            { key: THAWED_KEY },
            ...(bean.frozenId ? [{ text: bean.frozenId }] : []),
          ]
        : []),
      ...(bean.decaffeinated
        ? [{ key: 'BEAN_DATA_DECAFFEINATED', short: DECAF_SHORT_KEY }]
        : []),
    ],
    others: [
      ...(roaster ? [roaster] : []),
      ...typePart,
      ...(countries ? [{ text: countries }] : []),
    ],
  };
}

/** The values of an origin that "Herkunft" joins into one cell. */
export const ORIGIN_KEYS: readonly BeanCardKey[] = [
  'country',
  'region',
  'variety',
  'processing',
];

/**
 * The origin of a bean as one text, of the values `keys` names as far as
 * recorded: "Kenia · Kiambu · SL28 · Gewaschen"; a blend by its sorts with
 * their shares, "60 % Brasilien, 40 % Indien". Empty without a value.
 */
export function beanOrigin(
  bean: { readonly bean_information?: readonly Partial<IBeanInformation>[] },
  keys: readonly BeanCardKey[],
): string {
  const origins = (bean.bean_information ?? []).filter(
    (one) => !!one && String(one.country ?? '').trim() !== '',
  );
  if (origins.length > 1 && keys.includes('country')) {
    return origins
      .map((one) => {
        const share = Number(one.percentage);
        const country = String(one.country).trim();
        return share > 0 ? `${share} % ${country}` : country;
      })
      .join(', ');
  }
  return ORIGIN_KEYS.filter((key) => keys.includes(key))
    .map((key) => originValues(bean, key as Origin))
    .filter((text) => text !== '')
    .join(' · ');
}

/** A part of the line below the name; one that yields goes first where it is tight. */
export type LinePart = Part & { readonly yields?: boolean };

/**
 * The line below the name in the order shown: the facts, then the others,
 * of which only a roaster yields, and only with something after it. Compact
 * (`compact`) names a frozen bag only frozen and since when (`since`),
 * other beans with their `age` after the facts. The card of several
 * portions (`group`) names none of their ids, as it stands for all of them.
 */
export function beanLine(
  bean: SublineFields,
  inLine: ReadonlySet<BeanCardKey>,
  compact?: { readonly age?: string; readonly since?: string },
  group = false,
): LinePart[] {
  const line = beanSubline(bean, inLine, true);
  const facts = group
    ? line.facts.filter(
        (part) => !('text' in part) || part.text !== bean.frozenId,
      )
    : line.facts;
  const others = line.others;
  const roaster =
    inLine.has('roaster') && !isFrozen(bean) && roasterPart(bean) !== undefined;
  const rest = others.map((part, index): LinePart =>
    roaster && index === 0 && others.length > 1
      ? { ...part, yields: true }
      : part,
  );
  if (compact?.since && isFrozen(bean)) {
    return [facts[0], { text: compact.since }, ...rest];
  }
  const age = compact?.age ? [{ text: compact.age }] : [];
  return [...facts, ...age, ...rest];
}

/** A value of the card: a key to translate, a stored text, a date or a cost. */
export type BeanCardValue =
  | Part
  | { readonly date: string }
  | { readonly cost: number }
  | { readonly flavors: StoredFlavor };

type CardBean = DeepReadonly<IBean>;

function hasFlavors(flavor: StoredFlavor | undefined): boolean {
  return (
    Object.values(flavor?.predefined_flavors ?? {}).some(
      (on) => on !== false,
    ) ||
    (flavor?.custom_flavors ?? []).some(
      (text) => typeof text === 'string' && text.trim() !== '',
    )
  );
}

function text(value: string | number): BeanCardValue | undefined {
  const shown = String(value).trim();
  return shown === '' ? undefined : { text: shown };
}

function known(value: string, prefix: string): BeanCardValue | undefined {
  return value && value !== 'UNKNOWN' ? { key: prefix + value } : undefined;
}

function roastValue(
  bean: Pick<CardBean, 'roast' | 'roast_custom'>,
): BeanCardValue | undefined {
  const roast = bean.roast as string;
  if (!roast) {
    return undefined;
  }
  switch (roastShownAs(bean)) {
    case 'custom':
      return text(bean.roast_custom);
    case 'named':
      // A name of older data the list no longer knows stays as stored.
      return text(ROASTS_ENUM[roast as keyof typeof ROASTS_ENUM] ?? roast);
    default:
      return undefined;
  }
}

const date =
  (key: 'roastingDate' | 'buyDate' | 'bestDate' | 'openDate') =>
  (bean: CardBean): BeanCardValue | undefined =>
    bean[key] ? { date: bean[key] } : undefined;
const positive =
  (key: 'weight' | 'rating' | 'roast_range') =>
  (bean: CardBean): BeanCardValue | undefined =>
    bean[key] > 0 ? text(bean[key]) : undefined;
const stored =
  (key: 'aromatics' | 'cupping_points' | 'url' | 'ean_article_number') =>
  (bean: CardBean): BeanCardValue | undefined =>
    text(bean[key] ?? '');
const origin =
  (key: Origin) =>
  (bean: CardBean): BeanCardValue | undefined =>
    text(originValues(bean, key));

/**
 * The value of each key on the card. Roaster and country say nothing for a
 * frozen bag, whose line names its freezing.
 */
const VALUES: Readonly<
  Record<BeanCardKey, (bean: CardBean) => BeanCardValue | undefined>
> = {
  roaster: (bean) => (isFrozen(bean) ? undefined : roasterPart(bean)),
  country: (bean) => (isFrozen(bean) ? undefined : origin('country')(bean)),
  weight: positive('weight'),
  rating: positive('rating'),
  roastingDate: date('roastingDate'),
  roast: roastValue,
  roast_range: positive('roast_range'),
  bean_roasting_type: (bean) =>
    known(bean.bean_roasting_type, 'BEAN_ROASTING_TYPE_'),
  beanMix: (bean) => known(bean.beanMix, 'BEAN_MIX_'),
  buyDate: date('buyDate'),
  bestDate: date('bestDate'),
  openDate: date('openDate'),
  cost: (bean) => (bean.cost > 0 ? { cost: bean.cost } : undefined),
  aromatics: stored('aromatics'),
  cupping_points: stored('cupping_points'),
  cupped_flavor: (bean) =>
    hasFlavors(bean.cupped_flavor)
      ? { flavors: bean.cupped_flavor }
      : undefined,
  url: stored('url'),
  ean_article_number: stored('ean_article_number'),
  region: origin('region'),
  farm: origin('farm'),
  farmer: origin('farmer'),
  elevation: origin('elevation'),
  variety: origin('variety'),
  processing: origin('processing'),
  harvest_time: origin('harvest_time'),
  percentage: origin('percentage'),
  certification: origin('certification'),
  purchasing_price: origin('purchasing_price'),
  fob_price: origin('fob_price'),
};

/** The value `key` of `bean` on its card, undefined without one. */
export function beanCardValue(
  bean: CardBean,
  key: BeanCardKey,
): BeanCardValue | undefined {
  return VALUES[key](bean);
}

/** How many portions of a bag show before a toggle expands the rest. */
export const VISIBLE_PORTIONS = 5;

/** A bean's brew usage as the card reads it. */
export interface BeanCardUsage {
  readonly brews: number;
  readonly grams: number;
  readonly lastBrewAt?: number;
}

/**
 * The combined brew usage of the portions of a bag: total brews, total
 * grams (to a tenth of a gram) and the most recent brew timestamp.
 */
export function portionsUsage(
  portions: readonly { readonly config: { readonly uuid: string } }[],
  usageOf: (uuid: string) => BeanCardUsage,
): BeanCardUsage {
  let brews = 0;
  let grams = 0;
  let lastBrewAt: number | undefined;
  for (const portion of portions) {
    const one = usageOf(portion.config.uuid);
    brews += one.brews;
    grams += one.grams;
    if (
      one.lastBrewAt !== undefined &&
      one.lastBrewAt > 0 &&
      (lastBrewAt === undefined || one.lastBrewAt > lastBrewAt)
    ) {
      lastBrewAt = one.lastBrewAt;
    }
  }
  return {
    brews,
    grams: Math.round(grams * 10) / 10,
    lastBrewAt,
  };
}

/**
 * The total cost of the portions of a bag, rounded to two decimal places;
 * undefined when none of them has a positive cost.
 */
export function portionsCost(
  portions: readonly Pick<DeepReadonly<IBean>, 'cost'>[],
): number | undefined {
  const total = portions.reduce(
    (sum, portion) =>
      portion.cost > 0 && Number.isFinite(portion.cost)
        ? sum + portion.cost
        : sum,
    0,
  );
  const rounded = Math.round(total * 100) / 100;
  return rounded > 0 ? rounded : undefined;
}

/**
 * The open date shared by all portions of a bag; undefined when any lacks
 * one or they differ.
 */
export function portionsOpenDate(
  portions: readonly Pick<DeepReadonly<IBean>, 'openDate'>[],
): string | undefined {
  const days = new Set(portions.map((portion) => portion.openDate));
  const [day] = days;
  return days.size === 1 && day ? day : undefined;
}

/**
 * The value `key` of a card standing for `bean` or a group of `portions`:
 * cost is summed across portions (splitting a bag divides its cost
 * proportionally) and openDate shows once only when all portions share it.
 */
export function bagCardValue(
  bean: CardBean,
  portions: readonly CardBean[],
  key: BeanCardKey,
): BeanCardValue | undefined {
  if (portions.length <= 1) {
    return beanCardValue(bean, key);
  }
  if (key === 'cost') {
    const cost = portionsCost(portions);
    return cost !== undefined ? { cost } : undefined;
  }
  if (key === 'openDate') {
    const dateValue = portionsOpenDate(portions);
    return dateValue ? { date: dateValue } : undefined;
  }
  return beanCardValue(bean, key);
}

/** Per-portion fields that can differ within one bag. */
export type PortionDiffKey = 'cost' | 'openDate';

/**
 * Which of the chosen card keys (`chosen`) differ across `portions`, so
 * individual portion rows only surface values the user enabled that are not
 * already identical for the whole bag.
 */
export function portionDifferingKeys(
  portions: readonly Pick<DeepReadonly<IBean>, 'cost' | 'openDate'>[],
  chosen: ReadonlySet<BeanCardKey>,
): ReadonlySet<PortionDiffKey> {
  const differing = new Set<PortionDiffKey>();
  if (portions.length <= 1) {
    return differing;
  }
  if (chosen.has('openDate')) {
    const dates = new Set(portions.map((portion) => portion.openDate ?? ''));
    if (dates.size > 1) {
      differing.add('openDate');
    }
  }
  if (chosen.has('cost')) {
    const costs = new Set(
      portions.map((portion) =>
        portion.cost > 0 && Number.isFinite(portion.cost)
          ? Math.round(portion.cost * 100) / 100
          : 0,
      ),
    );
    if (costs.size > 1) {
      differing.add('cost');
    }
  }
  return differing;
}

/**
 * The values of `bean` in `level`: closed on the card, and open below it,
 * in the order of the card; only those it has.
 */
export function beanLevelKeys(
  settings: BeanCardSettings,
  bean: CardBean,
  level: CardLevel,
  portions: readonly CardBean[] = [],
): { short: BeanCardKey[]; more: BeanCardKey[] } {
  // Compact and standard keep a fixed place for a value the bean lacks, so
  // every card of the list is alike; detailed and an open card leave it out,
  // but still say that the weight of the bag was not recorded.
  const holds = level !== 'detailed';
  return cardLevelKeys(
    beanCardSource(settings),
    level,
    (key) => bagCardValue(bean, portions, key) !== undefined,
    {
      held: (key) => holds || key === 'weight',
      // The rating of an open card stands in its head, not among its values.
      free: (key) => key === 'rating',
    },
  );
}

/**
 * The names (label keys) of the values a bean card shows closed in `level`
 * when the bean has them all.
 */
export function beanLevelLabels(
  settings: BeanCardSettings,
  level: CardLevel,
): string[] {
  return cardLevelKeys(beanCardSource(settings), level, () => true).short.map(
    beanCardLabel,
  );
}

/** A portion of a frozen bag as its row shows it. */
export interface PortionLine<T> {
  readonly portion: T;
  /** 1 for the portion frozen first. */
  readonly number: number;
  /** 0 when the portion has no weight. */
  readonly grams: number;
}

type Portion = Pick<
  DeepReadonly<IBean>,
  'frozenId' | 'weight' | 'frozenDate'
> & {
  readonly config: { readonly uuid: string; readonly unix_timestamp: number };
};

/**
 * The portions of a frozen bag in the order of their numbers, so a portion
 * keeps its number whatever the list is sorted by and once another portion
 * of its bag is thawed. `numbers` are those of `portionNumbers`; without one,
 * a portion is numbered by when it was made among `portions`. Each has the
 * grams its brews (`used`) left of it, as the rest of the bag counts them.
 */
export function portionLines<T extends Portion>(
  portions: readonly T[],
  numbers: ReadonlyMap<string, number> = new Map(),
  used: (portion: T) => number = () => 0,
): PortionLine<T>[] {
  return [...portions]
    .sort((a, b) => a.config.unix_timestamp - b.config.unix_timestamp)
    .map((portion, index) => ({
      portion,
      number: numbers.get(portion.config.uuid) ?? index + 1,
      grams: beanRemaining(portion, { grams: used(portion) }).grams,
    }))
    .sort((a, b) => a.number - b.number);
}

/** The day the portions of a bag were frozen, named once above them; none when they differ. */
export function bagFrozenDate(
  portions: readonly Pick<DeepReadonly<IBean>, 'frozenDate'>[],
): string | undefined {
  const days = new Set(portions.map((portion) => portion.frozenDate));
  const [day] = days;
  return days.size === 1 && day ? day : undefined;
}

/**
 * What stands once above the portions of a bag: the day frozen portions
 * were frozen, or that thawed ones are thawed, with the day they were
 * thawed where they share it; nothing for portions in different states or
 * frozen on different days.
 */
export function bagDay(
  portions: readonly Pick<DeepReadonly<IBean>, 'frozenDate' | 'unfrozenDate'>[],
): { readonly thawed: boolean; readonly day?: string } | undefined {
  if (portions.every(isFrozen)) {
    const day = bagFrozenDate(portions);
    return day ? { thawed: false, day } : undefined;
  }
  if (!portions.every((portion) => !!portion.unfrozenDate)) {
    return undefined;
  }
  const days = new Set(portions.map((portion) => portion.unfrozenDate));
  const [day] = days;
  return days.size === 1 ? { thawed: true, day } : { thawed: true };
}

/** What a row of the bean chooser of a filter shows below the name of a bean. */
export interface BeanPickRow {
  /** The roaster, or "Self-roasted". */
  readonly roaster?: Part;
  /** Frozen with its id and the day since, or thawed with its id. */
  readonly frozen?: {
    readonly key: string;
    readonly id?: string;
    readonly since?: string;
  };
  /** The stored roast date. */
  readonly roasted?: string;
  /** The grams the brews consumed of a bag of `weight`. */
  readonly used?: { readonly grams: number; readonly weight: number };
  /** The key of the roast type. */
  readonly type?: string;
}

/**
 * The row of `bean` in the bean chooser of a filter, as the bean selection
 * of before named it: roaster, freezing, roast date, what of the bag its
 * brews consumed (`usedGrams`) and roast type; what is not recorded is left
 * out. A frozen bean keeps its roaster here.
 */
export function beanPickRow(bean: CardBean, usedGrams: number): BeanPickRow {
  const roaster = roasterPart(bean);
  const type = known(bean.bean_roasting_type, 'BEAN_ROASTING_TYPE_');
  const weight = bean.weight;
  const thawed = !!bean.frozenDate && !!bean.unfrozenDate;
  const id = bean.frozenId ? { id: bean.frozenId } : {};
  return {
    ...(roaster ? { roaster } : {}),
    ...(isFrozen(bean)
      ? {
          frozen: {
            key: 'FROZEN_BEANS',
            ...id,
            ...(bean.frozenDate ? { since: bean.frozenDate } : {}),
          },
        }
      : thawed
        ? { frozen: { key: THAWED_KEY, ...id } }
        : {}),
    ...(bean.roastingDate ? { roasted: bean.roastingDate } : {}),
    ...(weight > 0 && Number.isFinite(weight)
      ? {
          // To a tenth of a gram, as the rest of the bag is shown.
          used: { grams: Math.round(Math.max(0, usedGrams) * 10) / 10, weight },
        }
      : {}),
    ...(type && 'key' in type ? { type: type.key } : {}),
  };
}
