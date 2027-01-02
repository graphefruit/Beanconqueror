import { isNil, omit, omitBy } from 'lodash';

import type { BEAN_ROASTING_TYPE_ENUM } from '../../enums/beans/beanRoastingType';
import { BEAN_SORT_AFTER } from '../../enums/beans/beanSortAfter';
import { BEAN_SORT_ORDER } from '../../enums/beans/beanSortOrder';
import type { IBean } from '../../interfaces/bean/iBean';
import type { IBeanPageFilter } from '../../interfaces/bean/iBeanPageFilter';
import type { IBeanPageSort } from '../../interfaces/bean/iBeanPageSort';
import { filterSaid } from '../core/filter-said';
import { FilterValue, ratingRangeText } from '../core/filter-value';
import type { DeepReadonly } from '../core/read-only';
import { SELF_ROASTED_KEY } from './bean-card-rules';
import {
  BEAN_STATE_NAMES,
  beanFilterValues,
  START_STATES,
  type BeanFilterKind,
  type BeanSegment,
  type BeanSheetCounts,
} from './bean-list-rules';
import { roastingTypeOf } from './bean-rules';
import {
  filterRoasters,
  isSameRange,
  type BeanSortChoice,
} from './bean-sheet-rules';

/**
 * What the sheet "Sort and filter" makes of the filter and the sort that are stored for a list of
 * beans, and the words for both on its key and its chips.
 */

/** A filter and a sort of beans as they are stored. */
export interface BeanListing {
  readonly filter: IBeanPageFilter;
  readonly sort: IBeanPageSort;
}

/** Both in the form of the sheet. */
export interface BeanFilterState {
  readonly sort: string;
  readonly reversed: boolean;
  /** The switches that are on, by `ONLY`. */
  readonly only: readonly string[];
  /** Roasting types and roasters, each led by its group. */
  readonly picked: readonly string[];
}

export interface BeanFilterWords {
  readonly t: (key: string, params?: Record<string, unknown>) => string;
  readonly number: (value: number) => string;
  /** A stored day as the lists of beans write it. */
  readonly day: (stored: string) => string;
  readonly maxRating: number;
}

/** A bean stores the key of its roasting type ("FILTER"), not its value. */
const ROASTING_TYPES = [
  'FILTER',
  'ESPRESSO',
  'OMNI',
  'UNKNOWN',
] as const satisfies readonly (keyof typeof BEAN_ROASTING_TYPE_ENUM)[];

const TYPE = 'type:';
const ROASTER = 'roaster:';

const ONLY = [
  { value: 'favourite', label: 'LIST_ONLY_FAVOURITES' },
  { value: 'self_roasted', label: 'LIST_ONLY_SELF_ROASTED' },
] as const;

/** By name while nobody has sorted the beans, as they stand then. */
const sortedAfter = (sort: IBeanPageSort): BEAN_SORT_AFTER =>
  sort.sort_after === BEAN_SORT_AFTER.UNKOWN
    ? BEAN_SORT_AFTER.NAME
    : sort.sort_after;

const isReversed = (sort: IBeanPageSort): boolean =>
  sort.sort_order === BEAN_SORT_ORDER.DESCENDING;

/**
 * A stored filter, whatever app has stored it: what it lacks leaves nothing out. Nor does an empty
 * list of roasters. The sheet of before kept one where the last of them was unticked, and no bean
 * would pass it. A rating up to `topRating`, the best one of all beans, is none either.
 */
export function storedBeanFilter(
  stored: DeepReadonly<Partial<IBeanPageFilter>> | undefined,
  none: IBeanPageFilter,
  topRating = none.rating.upper,
): IBeanPageFilter {
  const filter = { ...none, ...omitBy(stored, isNil) };
  if (isWhole(filter.rating, { ...none.rating, upper: topRating })) {
    filter.rating = none.rating;
  }
  return filter.bean_roaster?.length
    ? filter
    : (omit(filter, 'bean_roaster') as IBeanPageFilter);
}

export function beanFilterState({
  filter,
  sort,
}: BeanListing): BeanFilterState {
  return {
    sort: sortedAfter(sort),
    reversed: isReversed(sort),
    only: ONLY.map(({ value }) => value).filter((value) => filter[value]),
    picked: [
      ...(filter.bean_roasting_type ?? []).map((type) => TYPE + type),
      ...(filter.bean_roaster ?? []).map((roaster) => ROASTER + roaster),
    ],
  };
}

/** What was chosen in the sheet; what it does not ask for stays as it was `before`. */
export function chosenBeanListing(
  chosen: BeanFilterState,
  before: BeanListing,
): BeanListing {
  const picked = (group: string) =>
    chosen.picked
      .filter((value) => value.startsWith(group))
      .map((value) => value.slice(group.length));
  const roasters = picked(ROASTER);
  const shown = beanFilterState(before);
  const isSorted =
    chosen.sort !== shown.sort || chosen.reversed !== shown.reversed;
  return {
    filter: {
      ...omit(before.filter, 'bean_roaster'),
      favourite: chosen.only.includes('favourite'),
      self_roasted: chosen.only.includes('self_roasted'),
      bean_roasting_type: picked(TYPE) as unknown as BEAN_ROASTING_TYPE_ENUM[],
      // The beans keep to the roasters whenever they are set, also to none.
      ...(roasters.length > 0 ? { bean_roaster: roasters } : {}),
    } as IBeanPageFilter,
    // Kept as it was, the names stay sorted as the language does ("Ä" after "A").
    sort: isSorted
      ? {
          sort_after: chosen.sort as BEAN_SORT_AFTER,
          sort_order: chosen.reversed
            ? BEAN_SORT_ORDER.DESCENDING
            : BEAN_SORT_ORDER.ASCENDING,
        }
      : before.sort,
  };
}

/**
 * The values to pick: roasting types, and the roasters of `beans`. An unknown type is offered
 * only where a bean has none, or while the list is narrowed to it.
 */
export function beanFilterGroups(
  beans: readonly Pick<
    DeepReadonly<IBean>,
    'name' | 'roaster' | 'bean_roasting_type'
  >[],
  { bean_roasting_type: chosen }: Pick<IBeanPageFilter, 'bean_roasting_type'>,
  t: BeanFilterWords['t'],
): { title: string; options: { value: string; label: string }[] }[] {
  const isUnknown = (type: IBean['bean_roasting_type']) =>
    String(type) === 'UNKNOWN';
  const withUnknown =
    chosen.some(isUnknown) ||
    beans.some((bean) => isUnknown(roastingTypeOf(bean)));
  return [
    {
      title: t('BEAN_DATA_ROASTING_TYPE'),
      options: ROASTING_TYPES.filter(
        (type) => type !== 'UNKNOWN' || withUnknown,
      ).map((type) => ({
        value: TYPE + type,
        label: t(`BEAN_ROASTING_TYPE_${type}`),
      })),
    },
    {
      title: t('BEAN_DATA_ROASTER'),
      options: filterRoasters(beans).map((roaster) => ({
        value: ROASTER + roaster,
        label: roaster,
      })),
    },
  ].filter((group) => group.options.length > 0);
}

/** The switches; "Only self-roasted" only while roasting is switched on. */
export function beanFilterOnly(
  counts: Pick<BeanSheetCounts, 'favourite' | 'selfRoasted'>,
  withRoasting: boolean,
  t: BeanFilterWords['t'],
): { value: string; label: string; count: number }[] {
  const count = {
    favourite: counts.favourite,
    self_roasted: counts.selfRoasted,
  };
  return ONLY.filter(
    ({ value }) => value !== 'self_roasted' || withRoasting,
  ).map(({ value, label }) => ({
    value,
    label: t(label),
    count: count[value],
  }));
}

/** The counts of the switches and the roasters, by their values in the sheet. */
export function beanFilterCounts({
  favourite,
  selfRoasted,
  roasters,
}: BeanSheetCounts): Map<string, number> {
  return new Map<string, number>([
    ...[...roasters].map(
      ([roaster, count]) => [ROASTER + roaster, count] as const,
    ),
    ['favourite', favourite],
    ['self_roasted', selfRoasted],
  ]);
}

/** "Sort and filter, sorted by bean name, ascending, 2 filters set". */
export function beanFilterSaid(
  { sort }: Pick<BeanListing, 'sort'>,
  filters: number,
  sorts: readonly BeanSortChoice[],
  {
    t,
    language,
  }: { readonly t: BeanFilterWords['t']; readonly language: string },
): string {
  const after = sorts.find((one) => one.after === sortedAfter(sort));
  const order = [
    after ? t(after.label) : '',
    t(isReversed(sort) ? 'DESCENDING' : 'ASCENDING'),
  ].join(', ');
  return filterSaid(t('LIST_FILTER_SAY', { order }), filters, language, t);
}

/** A chip for each value that narrows the list, in the words of the sheet. */
export function beanFilterChips(
  values: readonly FilterValue<BeanFilterKind>[],
  filter: IBeanPageFilter,
  words: BeanFilterWords,
): { key: string; label: string }[] {
  return values.map(({ key, kind, value }) => ({
    key,
    label: chipText(kind, value, filter, words),
  }));
}

/** From one value to another, both of them included. */
export interface ValueRange {
  readonly lower: number;
  readonly upper: number;
}

/** How dark and when: the days as they are stored, '' for none. */
export interface RoastRange extends ValueRange {
  readonly from: string;
  readonly to: string;
}

/** What the sheet asks for from one value to another. */
export interface BeanFilterRanges {
  readonly rating: ValueRange;
  readonly roast: RoastRange;
}

const isWhole = (range: ValueRange, whole: ValueRange): boolean =>
  range.lower <= whole.lower && range.upper >= whole.upper;

/**
 * As they are stored, but no wider than the scale of the ratings, which can have changed.
 * `topRating` lies above it where a bean was rated on a larger one before.
 */
export function beanFilterRanges(
  filter: IBeanPageFilter,
  none: IBeanPageFilter,
  topRating = none.rating.upper,
): BeanFilterRanges {
  const { rating, roast_range: degree } = { ...none, ...filter };
  return {
    rating: {
      lower: Math.max(rating.lower, none.rating.lower),
      upper: isSameRange(rating, none.rating)
        ? topRating
        : Math.min(rating.upper, topRating),
    },
    roast: {
      lower: degree.lower,
      upper: degree.upper,
      from: filter.roastingDateStart ?? '',
      to: filter.roastingDateEnd ?? '',
    },
  };
}

/**
 * To be stored. From 0 to the top of the scale is stored with -1 below where a bean is rated above
 * it, or it would be the same as nothing chosen, which lets that bean pass.
 */
export function chosenBeanRanges(
  { rating, roast: { lower, upper, from, to } }: BeanFilterRanges,
  none: IBeanPageFilter,
  topRating = none.rating.upper,
): Pick<
  IBeanPageFilter,
  'rating' | 'roast_range' | 'roastingDateStart' | 'roastingDateEnd'
> {
  const top = { lower: none.rating.lower, upper: topRating };
  return {
    rating: isWhole(rating, top)
      ? none.rating
      : {
          lower: isSameRange(rating, none.rating) ? -1 : rating.lower,
          upper: rating.upper,
        },
    roast_range: { lower, upper },
    roastingDateStart: from,
    roastingDateEnd: to,
  };
}

/** The roast as the values of its property in the sheet; none while it leaves nothing out. */
export function roastValues(
  roast: RoastRange,
  none: IBeanPageFilter,
): string[] {
  const { lower, upper, from, to } = roast;
  return roastFilterValues(roast, none).length > 0
    ? [String(lower), String(upper), from, to]
    : [];
}

export function roastOf(
  values: readonly string[],
  none: IBeanPageFilter,
): RoastRange {
  if (values.length === 0) {
    return beanFilterRanges(none, none).roast;
  }
  const [lower, upper, from, to] = values;
  return { lower: Number(lower), upper: Number(upper), from, to };
}

/** The roast in the words of its chips. */
export function roastText(
  values: readonly string[],
  none: IBeanPageFilter,
  words: BeanFilterWords,
): string {
  const roast = roastOf(values, none);
  return beanFilterChips(
    roastFilterValues(roast, none),
    withRoast(roast, none),
    words,
  )
    .map(({ label }) => label)
    .join(', ');
}

const withRoast = (roast: RoastRange, none: IBeanPageFilter) => ({
  ...none,
  ...chosenBeanRanges({ rating: none.rating, roast }, none),
});

const roastFilterValues = (roast: RoastRange, none: IBeanPageFilter) =>
  beanFilterValues(withRoast(roast, none), none, START_STATES);

function chipText(
  kind: BeanFilterKind,
  value: string,
  { rating, roast_range: roast }: IBeanPageFilter,
  { t, number, day, maxRating }: BeanFilterWords,
): string {
  switch (kind) {
    case 'favourite':
      return t('LIST_CHIP_FAVOURITES');
    case 'self_roasted':
      return t(SELF_ROASTED_KEY);
    case 'state':
      return t(BEAN_STATE_NAMES[value as BeanSegment]);
    case 'type':
      return t(`BEAN_ROASTING_TYPE_${value}`);
    case 'roaster':
      return value;
    case 'rating': {
      const text = ratingRangeText(rating, maxRating, number);
      return t(text.key, text.params);
    }
    case 'roast':
      return t('LIST_CHIP_ROAST_RANGE', {
        lower: number(roast.lower),
        upper: number(roast.upper),
      });
    case 'from':
      return t('LIST_CHIP_ROASTED_FROM', { date: day(value) });
    case 'to':
      return t('LIST_CHIP_ROASTED_TO', { date: day(value) });
  }
}
