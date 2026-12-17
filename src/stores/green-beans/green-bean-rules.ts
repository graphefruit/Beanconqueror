import { BEAN_SORT_AFTER } from '../../enums/beans/beanSortAfter';
import { BEAN_SORT_ORDER } from '../../enums/beans/beanSortOrder';
import { IBean } from '../../interfaces/bean/iBean';
import { IBeanPageSort } from '../../interfaces/bean/iBeanPageSort';
import { IGreenBean } from '../../interfaces/green-bean/iGreenBean';
import { DeepReadonly } from '../core/read-only';
import {
  Roast,
  RoastIndex,
  roastIndex,
  roastStats,
} from '../roasts/roast-history-rules';

/** Rules about green beans for new code, as pure functions of store data. */

type GreenBeanFields<K extends keyof IGreenBean> = Pick<
  DeepReadonly<IGreenBean>,
  K
>;

type ListFields = GreenBeanFields<
  'name' | 'note' | 'aromatics' | 'ean_article_number' | 'date' | 'config'
>;

/** The tabs of the green bean page. */
export type GreenBeanSegment = 'open' | 'archive';

/** The key of a tab in the stored sorts. */
export const SORT_KEY = { open: 'OPEN', archive: 'ARCHIVED' } as const;

/** Whether a sort is chosen: both its field and its order. */
export function isSortActive(sort: Readonly<IBeanPageSort>): boolean {
  return (
    sort.sort_order !== BEAN_SORT_ORDER.UNKOWN &&
    sort.sort_after !== BEAN_SORT_AFTER.UNKOWN
  );
}

const compare = <V>(a: V, b: V): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The green beans of a list in the order given unless a sort is chosen,
 * then those that have the search text in their name, notes, flavours or
 * article number. By name, the upper-case names are compared by character
 * code. By either date, ascending puts the newest first, and descending is
 * the reverse of ascending: so the green bean page has always sorted.
 */
export function greenBeanView<G extends ListFields>(
  greenBeans: readonly G[],
  searchText: string,
  sort: Readonly<IBeanPageSort>,
): G[] {
  let view = [...greenBeans];
  if (isSortActive(sort)) {
    switch (sort.sort_after) {
      case BEAN_SORT_AFTER.NAME:
        view.sort((a, b) =>
          compare(a.name.toUpperCase(), b.name.toUpperCase()),
        );
        break;
      case BEAN_SORT_AFTER.PURCHASE_DATE:
        view.sort((a, b) => compare(b.date, a.date));
        break;
      case BEAN_SORT_AFTER.CREATION_DATE:
        view.sort((a, b) =>
          compare(b.config.unix_timestamp, a.config.unix_timestamp),
        );
        break;
    }
    if (sort.sort_order === BEAN_SORT_ORDER.DESCENDING) {
      view.reverse();
    }
  }
  const text = searchText.toLowerCase();
  if (text) {
    view = view.filter(
      (greenBean) =>
        greenBean.note?.toLowerCase().includes(text) ||
        greenBean.name?.toLowerCase().includes(text) ||
        greenBean.aromatics?.toLowerCase().includes(text) ||
        greenBean.ean_article_number?.toLowerCase().includes(text),
    );
  }
  return view;
}

type RoastedBean = Pick<
  DeepReadonly<IBean>,
  'bean_roast_information' | 'frozenGroupId'
>;

/** The beans roasted from the green bean with this uuid, in the order given. */
export function roastedFrom<
  B extends Pick<RoastedBean, 'bean_roast_information'>,
>(beans: readonly B[], greenBeanUuid: string): B[] {
  return beans.filter(
    (bean) => bean.bean_roast_information?.bean_uuid === greenBeanUuid,
  );
}

export interface RoastUse {
  /** The frozen portions of one bag count as one roast. */
  readonly count: number;
  /** The summed green bean weight of the roasts. */
  readonly used: number;
}

/** How often the green bean was roasted, and how much of it. */
export function roastUse(
  beans: readonly RoastedBean[],
  greenBeanUuid: string,
): RoastUse {
  const roasts = roastIndex(roastedFrom(beans, greenBeanUuid)).byGreenBean;
  const stats = roastStats(roasts.get(greenBeanUuid) ?? []);
  return { count: stats.count, used: stats.green };
}

/** The bar of the stock: 0–4 of four segments, undefined without a weight. */
export interface GreenBeanStock {
  readonly level: 0 | 1 | 2 | 3 | 4 | undefined;
  /** Grams left, never below 0. */
  readonly grams: number;
  /** Grams roasted beyond the weight recorded. */
  readonly over: number;
  /** A quarter of the weight or less left: the bar turns red. */
  readonly low: boolean;
}

/**
 * What is left of a green bean of `weight` g after the `used` g of its
 * roasts, in four segments rounded to the nearest quarter: all four only
 * before the first roast, at least one for any rest. Nothing is changed
 * when more was roasted than recorded; the rest is 0 and the excess told.
 */
export function greenBeanStock(weight: number, used: number): GreenBeanStock {
  if (!(weight > 0)) {
    return { level: undefined, grams: 0, over: 0, low: false };
  }
  const rest = weight - used;
  const grams = Math.max(0, rest);
  const share = grams / weight;
  const level =
    grams === 0
      ? 0
      : grams >= weight
        ? 4
        : (Math.min(3, Math.max(1, Math.round(share * 4))) as 1 | 2 | 3);
  return { level, grams, over: Math.max(0, -rest), low: share <= 0.25 };
}

type SearchFields = GreenBeanFields<
  'name' | 'note' | 'aromatics' | 'ean_article_number' | 'bean_information'
>;

/**
 * Whether `text` is in the name, notes, flavours or article number of the
 * green bean, or in the country, region, variety or processing of an origin.
 */
export function greenBeanMatches(
  greenBean: SearchFields,
  text: string,
): boolean {
  const wanted = text.trim().toLowerCase();
  // Older versions stored some of them as numbers or null.
  const values: (string | number | null | undefined)[] = [
    greenBean.name,
    greenBean.note,
    greenBean.aromatics,
    greenBean.ean_article_number,
    ...(greenBean.bean_information ?? []).flatMap((origin) => [
      origin?.country,
      origin?.region,
      origin?.variety,
      origin?.processing,
    ]),
  ];
  return values.some((value) =>
    String(value ?? '')
      .toLowerCase()
      .includes(wanted),
  );
}

type SortFields = GreenBeanFields<'name' | 'date' | 'weight' | 'config'>;

/** The orders of the green bean list; another stored one sorts by the last roast. */
const SORTS: readonly BEAN_SORT_AFTER[] = [
  BEAN_SORT_AFTER.ROASTING_DATE,
  BEAN_SORT_AFTER.PURCHASE_DATE,
  BEAN_SORT_AFTER.WEIGHT_REMAINING,
  BEAN_SORT_AFTER.NAME,
  BEAN_SORT_AFTER.CREATION_DATE,
];

/**
 * The green beans in the order of `sort`, by default the last roasted
 * first. Never roasted ones come first there, the last bought of them
 * first; in every other order those without the value come last. As the
 * page has always sorted, "ascending" puts the newest date first, and the
 * least left or A first; "descending" turns that round.
 */
export function sortedGreenBeans<G extends SortFields>(
  greenBeans: readonly G[],
  sort: Readonly<IBeanPageSort>,
  index: RoastIndex,
): G[] {
  const field =
    isSortActive(sort) && SORTS.includes(sort.sort_after)
      ? sort.sort_after
      : BEAN_SORT_AFTER.ROASTING_DATE;
  const reversed =
    field === sort.sort_after && sort.sort_order === BEAN_SORT_ORDER.DESCENDING;
  const neverFirst = field === BEAN_SORT_AFTER.ROASTING_DATE;
  const bought = (greenBean: G) => Date.parse(greenBean.date) || null;
  const keyOf = (greenBean: G): number | string | null => {
    const stats = roastStats(
      index.byGreenBean.get(greenBean.config.uuid) ?? [],
    );
    switch (field) {
      case BEAN_SORT_AFTER.NAME:
        return greenBean.name ?? '';
      case BEAN_SORT_AFTER.PURCHASE_DATE:
        return bought(greenBean);
      case BEAN_SORT_AFTER.CREATION_DATE:
        return greenBean.config.unix_timestamp;
      case BEAN_SORT_AFTER.WEIGHT_REMAINING:
        return greenBean.weight > 0
          ? greenBeanStock(greenBean.weight, stats.green).grams
          : null;
      default:
        return Date.parse(stats.last ?? '') || null;
    }
  };
  const keys = new Map(greenBeans.map((entry) => [entry, keyOf(entry)]));
  const byName = (a: G, b: G) => (a.name ?? '').localeCompare(b.name ?? '');
  const withoutKey = (a: G, b: G) =>
    neverFirst
      ? (bought(b) ?? 0) - (bought(a) ?? 0) || byName(a, b)
      : byName(a, b);
  return [...greenBeans].sort((a, b) => {
    const keyA = keys.get(a) ?? null;
    const keyB = keys.get(b) ?? null;
    if (keyA === null && keyB === null) {
      return withoutKey(a, b);
    }
    if (keyA === null || keyB === null) {
      return (keyA === null) === neverFirst ? -1 : 1;
    }
    const order = compareKeys(keyA, keyB, field);
    return (reversed ? -order : order) || byName(a, b);
  });
}

/** By name A first, by the weight left the least first, by a date the newest first. */
function compareKeys(
  a: number | string,
  b: number | string,
  field: BEAN_SORT_AFTER,
): number {
  if (typeof a === 'string' || typeof b === 'string') {
    return String(a).localeCompare(String(b));
  }
  return field === BEAN_SORT_AFTER.WEIGHT_REMAINING ? a - b : b - a;
}

/** What deleting a green bean takes along, as the user sees it. */
export interface GreenBeanDeleteCounts {
  /** The roasted beans the bean list shows; an empty rest of a bag is deleted without being counted. */
  readonly beans: number;
  /** The roasts they come from; fewer than `beans` when portions were frozen. */
  readonly roasts: number;
  /** The brews deleted with them. */
  readonly brews: number;
  /** The brews that keep their other beans. */
  readonly keptBrews: number;
}

/** The counts for deleting a green bean with these `roasts` and what its brews become. */
export function greenBeanDeleteCounts(
  roasts: readonly Roast[],
  brews: { readonly deleted: number; readonly kept: number },
): GreenBeanDeleteCounts {
  return {
    beans: roasts.reduce((sum, roast) => sum + roast.beans.length, 0),
    roasts: roasts.length,
    brews: brews.deleted,
    keptBrews: brews.kept,
  };
}

/** The fields a repeated green bean takes over from the one it repeats. */
type RepeatedFields =
  | 'name'
  | 'note'
  | 'aromatics'
  | 'weight'
  | 'cost'
  | 'decaffeinated'
  | 'url'
  | 'ean_article_number'
  | 'cupping_points'
  | 'bean_information';

/**
 * What a new green bean takes over from the one it repeats: roastable, with
 * copies of its varieties, so the form never changes the repeated one.
 * Neither its buy date, rating, photos nor change info.
 */
export function repeatedGreenBean(
  template: GreenBeanFields<RepeatedFields>,
): Pick<IGreenBean, RepeatedFields | 'finished'> {
  return {
    name: template.name,
    note: template.note,
    aromatics: template.aromatics,
    weight: template.weight,
    cost: template.cost,
    decaffeinated: template.decaffeinated,
    url: template.url,
    ean_article_number: template.ean_article_number,
    cupping_points: template.cupping_points,
    bean_information: structuredClone(
      template.bean_information,
    ) as IGreenBean['bean_information'],
    finished: false,
  };
}
