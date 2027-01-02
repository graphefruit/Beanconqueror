import { IBean } from '../../interfaces/bean/iBean';
import { IBeanInformation } from '../../interfaces/bean/iBeanInformation';
import { groupedBy } from '../core/grouped-by';
import { DeepReadonly } from '../core/read-only';
import {
  beanCardValue,
  gramsLeft,
  portionsCost,
  sameValue,
} from './bean-card-rules';
import type { BeanCardKey } from './bean-field-rows-rules';
import { storedText } from './bean-page-rules';
import { isFrozen, storedTime } from './bean-rules';
import type { BeanUsage } from './bean-usage.store';
import { bagKey, packsOf } from './pack-group-rules';

/**
 * What the card of several bags of one coffee shows: which bag comes first,
 * in which state each is, how many there are and what they have in common.
 */

type UsageOf = (uuid: string) => BeanUsage;
type PackBean = Partial<
  Pick<DeepReadonly<IBean>, 'weight' | 'roastingDate' | 'finished'>
> & {
  readonly config: { readonly uuid: string; readonly unix_timestamp?: number };
};
type CardBean = DeepReadonly<IBean>;

/** The grams the brews left of a bag; undefined without a weight. */
export function packGrams(
  { weight, config }: PackBean,
  usageOf: UsageOf,
): number | undefined {
  return gramsLeft({ weight }, usageOf(config.uuid).grams);
}

/** How far a bag is used; undefined where nothing says so. */
export type PackState = 'opened' | 'full' | 'empty';

export function packState(
  bean: PackBean,
  usageOf: UsageOf,
): PackState | undefined {
  const usage = usageOf(bean.config.uuid);
  const grams = packGrams(bean, usageOf);
  if (grams === 0) {
    return 'empty';
  }
  if (usage.brews > 0) {
    return 'opened';
  }
  return grams === undefined ? undefined : 'full';
}

/** The latest time first, or the earliest; what has none comes last. */
function byTime(
  a: number | undefined,
  b: number | undefined,
  latestFirst: boolean,
): number {
  if (a === undefined || b === undefined) {
    return Number(a === undefined) - Number(b === undefined);
  }
  return latestFirst ? b - a : a - b;
}

const USE: readonly (PackState | undefined)[] = ['opened', 'full', 'empty'];

/**
 * The bags of a card, the one to brew with first: the opened ones, brewed
 * with last first; those not yet opened, roasted first first; the empty ones.
 * Archived bags by their roast date, the latest first.
 */
export function orderedPacks<T extends PackBean>(
  beans: readonly T[],
  usageOf: UsageOf,
): T[] {
  const packs = beans.map((bean) => ({
    bean,
    state: packState(bean, usageOf) ?? 'full',
    brewed: usageOf(bean.config.uuid).lastBrewAt,
    roasted: storedTime(bean.roastingDate),
  }));
  return packs
    .sort((a, b) => {
      const added =
        (a.bean.config.unix_timestamp ?? 0) -
        (b.bean.config.unix_timestamp ?? 0);
      if (a.bean.finished && b.bean.finished) {
        return byTime(a.roasted, b.roasted, true) || added;
      }
      return (
        USE.indexOf(a.state) - USE.indexOf(b.state) ||
        (a.state === 'full'
          ? byTime(a.roasted, b.roasted, false)
          : byTime(a.brewed, b.brewed, true)) ||
        added
      );
    })
    .map(({ bean }) => bean);
}

/**
 * The bag to brew with in place of the bean `uuid`, such as an archived one
 * of a brew that is repeated: the first of its group in stock, never a frozen
 * one. Undefined without a group or where none is in stock.
 */
export function openPackFor(
  beans: readonly CardBean[],
  uuid: string,
  usageOf: UsageOf,
): CardBean | undefined {
  const bags = packsOf(beans, uuid)?.flat() ?? [];
  return orderedPacks(
    bags.filter((bean) => !bean.finished && !isFrozen(bean)),
    usageOf,
  )[0];
}

/** Bags and thawed portions, which are counted apart. */
export interface PackCount {
  readonly packs: number;
  readonly portions: number;
}

/** Thawed portions are counted each, all other beans by their bag. */
export function packCount(
  beans: readonly (Pick<CardBean, 'frozenGroupId' | 'unfrozenDate'> & {
    readonly config: CardBean['config'];
  })[],
): PackCount {
  const bags = new Set<string>();
  let portions = 0;
  for (const bean of beans) {
    if (storedText(bean.frozenGroupId) && bean.unfrozenDate) {
      portions++;
    } else {
      bags.add(bagKey(bean));
    }
  }
  return { packs: bags.size, portions };
}

/** The grams left of them all; undefined where the weight of one is missing. */
export function packSum(
  beans: readonly PackBean[],
  usageOf: UsageOf,
): number | undefined {
  let sum = 0;
  for (const bean of beans) {
    const grams = packGrams(bean, usageOf);
    if (grams === undefined) {
      return undefined;
    }
    sum += grams;
  }
  return Math.round(sum * 10) / 10;
}

/**
 * What an empty bag holds in a value of the card. Weight and roast date are
 * those of the first bag and never compared here.
 */
const NOTHING = {
  roaster: '',
  rating: 0,
  roast: 'UNKNOWN',
  roast_range: 0,
  bean_roasting_type: 'UNKNOWN',
  beanMix: 'UNKNOWN',
  buyDate: '',
  bestDate: '',
  openDate: '',
  cost: 0,
  aromatics: '',
  cupping_points: '',
  cupped_flavor: undefined,
  url: '',
  ean_article_number: '',
} as const satisfies Partial<Record<keyof IBean & BeanCardKey, unknown>>;

const ORIGIN_KEYS = [
  'country',
  'region',
  'farm',
  'farmer',
  'elevation',
  'variety',
  'processing',
  'harvest_time',
  'percentage',
  'certification',
  'purchasing_price',
  'fob_price',
] as const satisfies readonly (keyof IBeanInformation & BeanCardKey)[];

/** The bags that hold something in `key`. A cost counts with the weight it was paid for. */
function holders(beans: readonly CardBean[], key: BeanCardKey) {
  return beans.flatMap((bean) => {
    const value = beanCardValue(bean, key);
    return value
      ? [
          {
            bean,
            value: key === 'cost' ? { ...value, per: bean.weight } : value,
          },
        ]
      : [];
  });
}

/** Whether the bags hold `key` differently; one that lacks it is no difference. */
export function packsDiffer(
  beans: readonly CardBean[],
  key: BeanCardKey,
): boolean {
  if (key === 'weight') {
    return false;
  }
  const [first, ...others] = holders(beans, key);
  return others.some(({ value }) => !sameValue(first.value, value));
}

/** Whether the bags were paid for differently; the portions of one hold a share of its cost each. */
export function bagCostsDiffer(beans: readonly CardBean[]): boolean {
  const bags = [...groupedBy(beans, bagKey).values()].map((bag) => ({
    ...bag[0],
    cost: portionsCost(bag) ?? 0,
    weight: bag.reduce((sum, { weight }) => sum + (Number(weight) || 0), 0),
  }));
  return packsDiffer(bags, 'cost');
}

/** The bag whose `key` all others share; undefined without one. */
function holderOf(
  beans: readonly CardBean[],
  key: BeanCardKey,
): CardBean | undefined {
  return packsDiffer(beans, key) ? undefined : holders(beans, key)[0]?.bean;
}

/** The note of all bags that have one; undefined where they differ. */
export function packsNote(
  beans: readonly Pick<CardBean, 'note'>[],
): string | undefined {
  const notes = new Set(
    beans.map(({ note }) => storedText(note).trim()).filter((note) => note),
  );
  return notes.size > 1 ? undefined : ([...notes][0] ?? '');
}

/**
 * The bags as one bean for their card: the first of `beans` with the values
 * all of them share and without those they hold differently. What belongs to
 * a single bag, as its time in the freezer, stands in its row.
 */
export function packsAsOne(beans: readonly CardBean[]): CardBean {
  const [first] = beans;
  const shared: Record<string, unknown> = {};
  for (const key of Object.keys(NOTHING) as (keyof typeof NOTHING)[]) {
    shared[key] = (holderOf(beans, key) ?? NOTHING)[key];
  }
  const origins: Record<string, unknown>[] = Array.from(
    {
      length: Math.max(
        ...beans.map((bean) => bean.bean_information?.length ?? 0),
      ),
    },
    () => ({}),
  );
  for (const key of ORIGIN_KEYS) {
    holderOf(beans, key)?.bean_information.forEach((origin, index) => {
      origins[index][key] = origin?.[key];
    });
  }
  return {
    ...first,
    ...shared,
    roast_custom: holderOf(beans, 'roast')?.roast_custom ?? '',
    decaffeinated: beans.every((bean) => bean.decaffeinated),
    note: packsNote(beans) ?? '',
    bean_information: origins,
    frozenDate: '',
    unfrozenDate: '',
    frozenId: '',
    frozenGroupId: '',
    frozenStorageType: 'UNKNOWN',
    frozenNote: '',
  } as unknown as CardBean;
}
