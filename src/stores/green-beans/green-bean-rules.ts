import { BEAN_SORT_AFTER } from '../../enums/beans/beanSortAfter';
import { BEAN_SORT_ORDER } from '../../enums/beans/beanSortOrder';
import { IBean } from '../../interfaces/bean/iBean';
import { IBeanPageSort } from '../../interfaces/bean/iBeanPageSort';
import { IGreenBean } from '../../interfaces/green-bean/iGreenBean';
import {
  BeanRemaining,
  beanRemaining,
  DECAF_SHORT_KEY,
  LinePart,
  Part,
} from '../beans/bean-card-rules';
import { countKey } from '../core/count-key';
import { searchKey } from '../core/name-match';
import { pluralKey } from '../core/plural-key';
import { DeepReadonly } from '../core/read-only';
import { TranslatedText } from '../delete-rules';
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

/** The stored sort of the green bean list, which keeps the key of its former tab. */
export const SORT_KEY = 'OPEN';

/** Whether a sort is chosen: both its field and its order. */
export function isSortActive(sort: Readonly<IBeanPageSort>): boolean {
  return (
    sort.sort_order !== BEAN_SORT_ORDER.UNKOWN &&
    sort.sort_after !== BEAN_SORT_AFTER.UNKOWN
  );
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

/** The bar of the stock as the bar of a bag, and the grams roasted beyond it. */
export interface GreenBeanStock extends BeanRemaining {
  /** Grams roasted beyond the weight recorded. */
  readonly over: number;
}

/**
 * What is left of a green bean of `weight` g after the `used` g of its
 * roasts, as the rest of a bag of beans (`beanRemaining`). Nothing is
 * changed when more was roasted than recorded; the rest is 0 and the excess
 * told.
 */
export function greenBeanStock(weight: number, used: number): GreenBeanStock {
  const remaining = beanRemaining({ weight }, { grams: used });
  return {
    ...remaining,
    over: remaining.level === undefined ? 0 : Math.max(0, used - weight),
  };
}

type SearchFields = GreenBeanFields<
  'name' | 'note' | 'aromatics' | 'ean_article_number' | 'bean_information'
>;

/**
 * Whether `text` is in the name, notes, flavours or article number of the
 * green bean, or in the country, region, variety or processing of an origin.
 * Case and accents do not matter, as in the bean list.
 */
export function greenBeanMatches(
  greenBean: SearchFields,
  text: string,
): boolean {
  const wanted = searchKey(text);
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
    searchKey(String(value ?? '')).includes(wanted),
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

/** A sort of the sheet "Sort and filter": its label and the words of its two orders. */
export interface GreenBeanSortChoice {
  readonly after: BEAN_SORT_AFTER;
  readonly label: string;
  readonly orders: readonly [string, string];
}

const NEWEST: readonly [string, string] = [
  'BREW_LIST_ORDER_NEWEST',
  'BREW_LIST_ORDER_OLDEST',
];

const SORT_CHOICES: readonly GreenBeanSortChoice[] = [
  {
    after: BEAN_SORT_AFTER.ROASTING_DATE,
    label: 'GREEN_BEAN_SORT_LAST_ROASTED',
    orders: NEWEST,
  },
  {
    after: BEAN_SORT_AFTER.PURCHASE_DATE,
    label: 'BEAN_SORT_PURCHASE_DATE',
    orders: NEWEST,
  },
  {
    after: BEAN_SORT_AFTER.WEIGHT_REMAINING,
    label: 'BEAN_SORT_WEIGHT_REMAINING',
    orders: ['PREPARATION_LIST_ORDER_FEWEST', 'PREPARATION_LIST_ORDER_MOST'],
  },
  {
    after: BEAN_SORT_AFTER.NAME,
    label: 'NAME',
    orders: ['PREPARATION_LIST_ORDER_AZ', 'PREPARATION_LIST_ORDER_ZA'],
  },
  {
    after: BEAN_SORT_AFTER.CREATION_DATE,
    label: 'BEAN_SORT_CREATION_DATE',
    orders: NEWEST,
  },
];

/** The sort that applies to `stored`, and whether it runs the other way. */
export function greenBeanSortShown(stored: Readonly<IBeanPageSort>): {
  readonly after: BEAN_SORT_AFTER;
  readonly reversed: boolean;
} {
  const after =
    isSortActive(stored) && SORTS.includes(stored.sort_after)
      ? stored.sort_after
      : BEAN_SORT_AFTER.ROASTING_DATE;
  return {
    after,
    reversed:
      after === stored.sort_after &&
      stored.sort_order === BEAN_SORT_ORDER.DESCENDING,
  };
}

/**
 * The sorts of the sheet: last roasted, purchase date, weight left and
 * name; the creation date only while it is the one stored, so a sort chosen
 * before stays.
 */
export function greenBeanSortChoices(
  stored: Readonly<IBeanPageSort>,
): readonly GreenBeanSortChoice[] {
  const created =
    greenBeanSortShown(stored).after === BEAN_SORT_AFTER.CREATION_DATE;
  return SORT_CHOICES.filter(
    (choice) => created || choice.after !== BEAN_SORT_AFTER.CREATION_DATE,
  );
}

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
  const { after: field, reversed } = greenBeanSortShown(sort);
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

type LineFields = GreenBeanFields<
  'finished' | 'decaffeinated' | 'bean_information'
>;

/** A stored value of an origin as text; older versions stored numbers or null. */
function originText(value: unknown): string {
  const text =
    typeof value === 'string' || typeof value === 'number'
      ? String(value).trim()
      : '';
  return text === '0' ? '' : text;
}

/** The countries of the origins of a green bean, each once. */
function countriesOf(greenBean: LineFields): string[] {
  return [
    ...new Set(
      (greenBean.bean_information ?? [])
        .map((origin) => originText(origin?.country))
        .filter((country) => country !== ''),
    ),
  ];
}

/**
 * The line below the name of a green bean card: "Archived" first, then
 * "country · region · processing" of its one origin, or the countries of
 * several, and "Decaf" last, which has a short form. Where the line is
 * tight, region and processing yield.
 */
export function greenBeanLine(greenBean: LineFields): LinePart[] {
  const origins = greenBean.bean_information ?? [];
  const one = origins.length === 1 ? origins[0] : undefined;
  const origin: LinePart[] = one
    ? [
        { text: originText(one.country) },
        { text: originText(one.region), yields: true },
        { text: originText(one.processing), yields: true },
      ]
    : countriesOf(greenBean).map((text) => ({ text }));
  return [
    ...(greenBean.finished ? [{ key: 'ARCHIVED' }] : []),
    ...origin.filter((part) => !('text' in part) || part.text !== ''),
    ...(greenBean.decaffeinated
      ? [{ key: 'BEAN_DATA_DECAFFEINATED', short: DECAF_SHORT_KEY }]
      : []),
  ];
}

/**
 * The lines below the name in the head of the green bean details:
 * "Archived", then the countries and "Decaf"; region and processing stand
 * in the group of the origin.
 */
export function greenBeanHead(greenBean: LineFields): Part[][] {
  const origin: Part[] = [
    ...countriesOf(greenBean).map((text) => ({ text })),
    ...(greenBean.decaffeinated ? [{ key: 'BEAN_DATA_DECAFFEINATED' }] : []),
  ];
  return [
    ...(greenBean.finished ? [[{ key: 'ARCHIVED' }]] : []),
    ...(origin.length > 0 ? [origin] : []),
  ];
}

type ListedFields = SortFields & SearchFields & GreenBeanFields<'finished'>;

/** What the green bean list shows, and what its count line says. */
export interface GreenBeanList<G> {
  readonly shown: G[];
  /** "of n": all green beans while archived ones are among the shown, else the current ones. */
  readonly total: number;
  /** The archived green beans among the shown. */
  readonly archived: number;
}

/**
 * The green beans of the list in the order of `sort`: the current ones, and
 * the archived ones too with the filter `archive`. A search finds in the
 * archive as well while the settings show it (`archiveShown`).
 */
export function greenBeanList<G extends ListedFields>(
  greenBeans: readonly G[],
  view: {
    readonly query: string;
    readonly archive: boolean;
    readonly archiveShown: boolean;
    readonly sort: Readonly<IBeanPageSort>;
    readonly index: RoastIndex;
  },
): GreenBeanList<G> {
  const query = view.query.trim();
  const listed = greenBeans.filter(
    (greenBean) =>
      !greenBean.finished ||
      (view.archiveShown && (view.archive || query !== '')),
  );
  const found = query
    ? listed.filter((greenBean) => greenBeanMatches(greenBean, query))
    : listed;
  const shown = sortedGreenBeans(found, view.sort, view.index);
  const archived = shown.filter((greenBean) => greenBean.finished).length;
  return {
    shown,
    total:
      view.archive || archived > 0
        ? listed.length
        : listed.filter((greenBean) => !greenBean.finished).length,
    archived,
  };
}

/** The texts of the sheet before deleting a green bean with roasts, and of the message after it. */
export interface GreenBeanDeleteTexts {
  /** "9 roasted beans (from 7 roasts) and 28 brews are deleted with it." */
  readonly text: readonly TranslatedText[];
  /** " · with 9 roasted beans and 28 brews", '' when nothing goes with it. */
  readonly along: readonly TranslatedText[];
}

/**
 * What deleting a green bean takes along, in words: the roasted beans the
 * bean list shows, the roasts they come from where portions make them more,
 * the brews deleted with them and those that keep their other beans.
 */
export function greenBeanDeleteTexts(
  counts: GreenBeanDeleteCounts,
  language: string,
): GreenBeanDeleteTexts {
  if (counts.beans === 0) {
    return { text: [], along: [] };
  }
  const beans =
    counts.beans > counts.roasts
      ? {
          key: pluralKey(
            'GREEN_BEAN_DELETE_BEANS_FROM',
            counts.roasts,
            language,
          ),
          params: { count: counts.roasts, beans: counts.beans },
        }
      : countKey('GREEN_BEAN_DELETE_BEANS', counts.beans, language);
  const plain = countKey('GREEN_BEAN_DELETE_BEANS', counts.beans, language);
  const brews = countKey('GREEN_BEAN_DELETE_BREWS', counts.brews, language);
  const kept =
    counts.keptBrews > 0
      ? [countKey('GREEN_BEAN_DELETE_KEEPS_BREWS', counts.keptBrews, language)]
      : [];
  const both = counts.brews > 0;
  return {
    text: [
      both
        ? { key: 'GREEN_BEAN_DELETE_TEXT_BREWS', params: { beans, brews } }
        : {
            key: pluralKey('GREEN_BEAN_DELETE_TEXT', counts.beans, language),
            params: { beans },
          },
      ...kept,
      { key: 'DELETE_SHEET_BACKUP', params: {} },
    ],
    along: [
      both
        ? {
            key: 'GREEN_BEAN_DELETED_ALONG_BREWS',
            params: { beans: plain, brews },
          }
        : { key: 'GREEN_BEAN_DELETED_ALONG', params: { beans: plain } },
    ],
  };
}
