import type { CardSignKind } from '../../components/ui/card-marks/card-marks.component';
import { BEAN_ROASTING_TYPE_ENUM } from '../../enums/beans/beanRoastingType';
import { ROASTS_ENUM } from '../../enums/beans/roasts';
import { IBean } from '../../interfaces/bean/iBean';
import { IBeanInformation } from '../../interfaces/bean/iBeanInformation';
import { CardLevel, cardLevelKeys } from '../core/card-level-rules';
import { localDay } from '../core/local-day';
import { positiveDecimal } from '../core/number-text';
import { DeepReadonly } from '../core/read-only';
import { StoredFlavor } from '../cupping/cupping-rules';
import {
  BeanCardKey,
  beanCardLabel,
  BeanCardSettings,
  beanCardSource,
} from './bean-field-rows-rules';
import {
  isFrozen,
  isSelfRoasted,
  roastShownAs,
  showsCostPerKg,
} from './bean-rules';
import type { BeanUsage } from './bean-usage.store';

/** Shown instead of the roaster of a bean roasted from own green beans. */
export const SELF_ROASTED_KEY = 'A11Y.SELF_ROASTED';
export const THAWED_KEY = 'BEAN_CARD_THAWED';
/** "Decaffeinated" where the line below the name of a green bean is tight. */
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
  /** The share of the bag that is left, 0 to 1. None without a weight. */
  readonly share: number | undefined;
  /** Grams left, never below 0. */
  readonly grams: number;
  /** A quarter of the bag or less left: the bar turns red. */
  readonly low: boolean;
}

/** The share of the bag at or below which it is nearly empty. */
const LOW_SHARE = 0.25;

/** The least share a rest shows, a tenth of the first of the four parts of the bar. */
const MIN_SHARE = 0.025;

/**
 * What is left of the bag of `bean` after the `grams` of its brews. The
 * bar fills in proportion to the rest, any rest at least a sliver, so that only an
 * empty bag reads as empty. `level` rounds it to the
 * nearest quarter, where only a bag not yet opened is 4 and any rest at
 * least 1, so only an empty bag is 0. A bean without a weight has no bar.
 */
export function beanRemaining(
  bean: { readonly weight: number },
  usage: { readonly grams: number },
): BeanRemaining {
  const weight = bean.weight;
  if (!(weight > 0) || !Number.isFinite(weight)) {
    return { level: undefined, share: undefined, grams: 0, low: false };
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
  return {
    level,
    share: grams > 0 ? Math.max(share, MIN_SHARE) : 0,
    grams,
    low: share <= LOW_SHARE,
  };
}

/** The grams the brews left of a bean; undefined without a weight. */
export function gramsLeft(
  bean: { readonly weight: number },
  used: number,
): number | undefined {
  const { level, grams } = beanRemaining(bean, { grams: used });
  return level === undefined ? undefined : grams;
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
 * The frozen portions of one bag: how many, the grams left of them all and
 * the weight of them all; a portion without a weight counts no grams.
 */
export function portionsRest<T extends { readonly weight: number }>(
  portions: readonly T[],
  used: (portion: T) => number,
): { count: number; grams: number; weight: number } {
  return {
    count: portions.length,
    weight:
      Math.round(
        portions.reduce(
          (sum, portion) =>
            portion.weight > 0 && Number.isFinite(portion.weight)
              ? sum + portion.weight
              : sum,
          0,
        ) * 10,
      ) / 10,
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
  | 'bean_roasting_type'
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
    String(origin?.[key] ?? '').trim(),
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

/** The roast category in words; none while it is unknown or none of today's. */
export function categoryPart(
  bean: Partial<Pick<SublineFields, 'bean_roasting_type'>>,
): { readonly key: string } | undefined {
  const type = bean.bean_roasting_type as string | undefined;
  return type && type !== 'UNKNOWN' && type in BEAN_ROASTING_TYPE_ENUM
    ? { key: `BEAN_ROASTING_TYPE_${type}` }
    : undefined;
}

/** The words that a sign leads. */
const SIGNS: Readonly<Record<string, CardSignKind>> = {
  FROZEN_BEANS: 'frozen',
  [THAWED_KEY]: 'thawed',
  [SELF_ROASTED_KEY]: 'selfRoasted',
};

/** The sign that leads `part` of a line below the name. */
export function signOf(
  part: object & { readonly key?: string },
): CardSignKind | undefined {
  return part.key === undefined ? undefined : SIGNS[part.key];
}

/**
 * The line below the name of a bean with the states that it does not name yet, so each
 * is there in words: frozen, where a portion names its id instead, and roasted from own
 * green beans, where the card shows no roaster.
 */
export function withStates<P extends object>(
  bean: Pick<SublineFields, 'frozenDate' | 'unfrozenDate'> & {
    readonly bean_roast_information?: { readonly bean_uuid?: string };
  },
  line: readonly P[],
): (P | { readonly key: string })[] {
  const missing = (holds: boolean, key: string) =>
    holds && !line.some((part) => 'key' in part && part.key === key)
      ? [{ key }]
      : [];
  return [
    ...missing(isFrozen(bean), 'FROZEN_BEANS'),
    ...line,
    ...missing(isSelfRoasted(bean), SELF_ROASTED_KEY),
  ];
}

/** A part of the line below the name; one that yields goes first where it is tight. */
export type LinePart = Part & { readonly yields?: boolean };

/** The line below the name of a bean: its state in the freezer, then what it is. */
export interface BeanLine {
  readonly state: readonly Part[];
  readonly others: readonly Part[];
}

/**
 * The line below the name. First the state: frozen or thawed with the frozen id, which a
 * thawed bag keeps, so it is still found by its label. Then decaffeinated, the roaster, or
 * "Self-roasted", and the roast category, as far as the card shows them (`shown`). The card
 * of several portions (`group`) names none of their ids, as it stands for all of them.
 */
export function beanLine(
  bean: SublineFields,
  shown: ReadonlySet<BeanCardKey>,
  group = false,
): BeanLine {
  const state = isFrozen(bean)
    ? 'FROZEN_BEANS'
    : bean.frozenDate && bean.unfrozenDate
      ? THAWED_KEY
      : undefined;
  const roaster = shown.has('roaster') ? roasterPart(bean) : undefined;
  const category = shown.has('bean_roasting_type')
    ? categoryPart(bean)
    : undefined;
  return {
    state: state
      ? [
          { key: state },
          ...(bean.frozenId && !group ? [{ text: bean.frozenId }] : []),
        ]
      : [],
    others: [
      ...(bean.decaffeinated ? [{ key: 'BEAN_DATA_DECAFFEINATED' }] : []),
      ...(roaster ? [roaster] : []),
      ...(category ? [category] : []),
    ],
  };
}

/**
 * The countries of a bean once each; of a blend with their shares, as far as they are
 * recorded: "60 % Brasilien, 40 % Indien".
 */
function countriesOf(bean: SublineFields): string {
  const origins = (bean.bean_information ?? []).filter(
    (one) => !!one && String(one.country ?? '').trim() !== '',
  );
  return [
    ...new Set(
      origins.map((one) => {
        const share = Number(one.percentage);
        const country = String(one.country).trim();
        return origins.length > 1 && share > 0
          ? `${share} % ${country}`
          : country;
      }),
    ),
  ].join(', ');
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

/** The value of each key on the card. */
const VALUES: Readonly<
  Record<BeanCardKey, (bean: CardBean) => BeanCardValue | undefined>
> = {
  roaster: roasterPart,
  country: (bean) => text(countriesOf(bean)),
  weight: positive('weight'),
  rating: positive('rating'),
  roastingDate: date('roastingDate'),
  roast: roastValue,
  roast_range: positive('roast_range'),
  bean_roasting_type: categoryPart,
  beanMix: (bean) => known(bean.beanMix, 'BEAN_MIX_'),
  buyDate: date('buyDate'),
  bestDate: date('bestDate'),
  openDate: date('openDate'),
  cost: (bean) => {
    const cost = positiveDecimal(bean.cost);
    return cost > 0 ? { cost } : undefined;
  },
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

/**
 * The combined brew usage of the portions of a bag: total brews and the
 * most recent brew time, as the store counts it for one bean.
 */
export function portionsUsage(
  portions: readonly { readonly config: { readonly uuid: string } }[],
  usageOf: (uuid: string) => BeanUsage,
): Pick<BeanUsage, 'brews' | 'lastBrewAt'> {
  let brews = 0;
  let lastBrewAt: number | undefined;
  for (const portion of portions) {
    const one = usageOf(portion.config.uuid);
    brews += one.brews;
    if (
      one.lastBrewAt !== undefined &&
      (lastBrewAt === undefined || one.lastBrewAt > lastBrewAt)
    ) {
      lastBrewAt = one.lastBrewAt;
    }
  }
  return { brews, lastBrewAt };
}

/** A stored cost to the cent; older entries may hold it as text. */
function centsOf(bean: Pick<CardBean, 'cost'>): number {
  return Math.round(positiveDecimal(bean.cost) * 100) / 100;
}

/**
 * The total cost of the portions of a bag, rounded to two decimal places;
 * undefined when none of them has a positive cost.
 */
export function portionsCost(
  portions: readonly Pick<CardBean, 'cost'>[],
): number | undefined {
  const total = portions.reduce((sum, portion) => sum + centsOf(portion), 0);
  const rounded = Math.round(total * 100) / 100;
  return rounded > 0 ? rounded : undefined;
}

/** A stored date and time as its calendar day on this device. */
function dayOf(stored: string): string {
  return localDay(Date.parse(stored) / 1000).day;
}

/** Two values of the card alike as shown: dates by their day. */
export function sameValue(
  a: BeanCardValue | undefined,
  b: BeanCardValue | undefined,
): boolean {
  if (a && b && 'date' in a && 'date' in b) {
    return dayOf(a.date) === dayOf(b.date);
  }
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Whether the portions of a bag hold the value `key` differently. The rest
 * of the weight is summed, never compared; cost is summed on the card and
 * still differs per portion.
 */
export function portionsDiffer(
  portions: readonly CardBean[],
  key: BeanCardKey,
): boolean {
  if (portions.length <= 1 || key === 'weight') {
    return false;
  }
  if (key === 'cost') {
    return new Set(portions.map(centsOf)).size > 1;
  }
  const [first, ...others] = portions.map((portion) =>
    beanCardValue(portion, key),
  );
  return others.some((value) => !sameValue(first, value));
}

/** What all portions of a bag share of `text`; undefined when they differ. */
function sharedText<T>(
  portions: readonly T[],
  text: (portion: T) => string,
): string | undefined {
  const texts = new Set(portions.map(text));
  const [shared] = texts;
  return texts.size === 1 ? shared : undefined;
}

/** The note shared by all portions of a bag; undefined when they differ. */
export function portionsNote(
  portions: readonly Pick<CardBean, 'note'>[],
): string | undefined {
  return sharedText(portions, (portion) => String(portion.note ?? '').trim());
}

/** How a bean is kept in the freezer: the key of its container and the note; '' for none. */
export interface FreezerLines {
  readonly container: string;
  readonly note: string;
}

type KeptBean = Pick<CardBean, 'frozenStorageType' | 'frozenNote'>;

/** Container and note of a bean in the freezer, which stay once it is thawed. */
export function freezerLines(bean: KeptBean): FreezerLines {
  const type = bean.frozenStorageType as string | undefined;
  return {
    container:
      type && type !== 'UNKNOWN' ? `BEAN_FREEZING_STORAGE_TYPE_${type}` : '',
    note: String(bean.frozenNote ?? '').trim(),
  };
}

/** Those all `beans` of a card share; what differs is undefined and stands in their rows. */
export function sharedFreezerLines(beans: readonly KeptBean[]): {
  readonly container?: string;
  readonly note?: string;
} {
  const lines = beans.map(freezerLines);
  return {
    container: sharedText(lines, (line) => line.container),
    note: sharedText(lines, (line) => line.note),
  };
}

/**
 * Cost and weight a price of a kilogram is worked out from: those of the whole bag where it
 * was split, and only if each of its portions has both. Undefined without one to show.
 */
export function perKgBasis(
  portions: readonly Pick<CardBean, 'cost' | 'weight'>[],
): { readonly cost: number; readonly weight: number } | undefined {
  const total = { cost: 0, weight: 0 };
  for (const portion of portions) {
    const cost = centsOf(portion);
    const weight = Number(portion.weight);
    if (!(cost > 0) || !(weight > 0) || !Number.isFinite(weight)) {
      return undefined;
    }
    total.cost += cost;
    total.weight += weight;
  }
  return showsCostPerKg(total) ? total : undefined;
}

/**
 * The value `key` of a card standing for `bean` or a group of `portions`:
 * weight and cost are summed across portions (splitting a bag divides its
 * cost proportionally); any other value shows once only when all portions
 * share it.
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
  if (key === 'weight') {
    const weighed = portions.find((portion) => portion.weight > 0);
    return weighed ? beanCardValue(weighed, key) : undefined;
  }
  return portionsDiffer(portions, key) ? undefined : beanCardValue(bean, key);
}

/**
 * The values chosen for `level` that the portions of a bag hold
 * differently, in the order of the card: each portion's row names its own.
 * `differ` tells them apart, for bags of one coffee by a rule of their own.
 */
export function portionDifferingKeys(
  settings: BeanCardSettings,
  level: CardLevel,
  portions: readonly CardBean[],
  differ = portionsDiffer,
): BeanCardKey[] {
  if (portions.length <= 1) {
    return [];
  }
  const { short, more } = cardLevelKeys(
    beanCardSource(settings),
    level,
    () => true,
    { free: (key) => key === 'rating' },
  );
  return [...short, ...more].filter((key) => differ(portions, key));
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
  return cardLevelKeys(
    beanCardSource(settings),
    level,
    (key) => bagCardValue(bean, portions, key) !== undefined,
    {
      // The weight of the bag and its roast date keep their place among the values of the
      // view, so none of the next view moves up for them.
      held: (key) =>
        key === 'weight' ||
        (key === 'roastingDate' &&
          level !== 'detailed' &&
          !portionsDiffer(portions, key)),
      // The rating of an open card leads its further values and takes the place of none.
      free: (key) => key === 'rating',
    },
  );
}

/** The values a bean card shows closed in `level` when the bean has them all. */
export function beanLevelChosen(
  settings: BeanCardSettings,
  level: CardLevel,
): BeanCardKey[] {
  return cardLevelKeys(beanCardSource(settings), level, () => true).short;
}

/** The names (label keys) of those values. */
export function beanLevelLabels(
  settings: BeanCardSettings,
  level: CardLevel,
): string[] {
  return beanLevelChosen(settings, level).map(beanCardLabel);
}

/** A portion of a frozen bag as its row shows it. */
export interface PortionLine<T> {
  readonly portion: T;
  /** 1 for the portion frozen first. */
  readonly number: number;
  /** What is left of it; undefined without a weight. */
  readonly grams: number | undefined;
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
      grams: gramsLeft(portion, used(portion)),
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
