import { BREW_SORT_AFTER } from '../../enums/brews/brewSortAfter';
import { BREW_SORT_ORDER } from '../../enums/brews/brewSortOrder';
import { IBrewPageFilter } from '../../interfaces/brew/iBrewPageFilter';
import { IBrewPageSort } from '../../interfaces/brew/iBrewPageSort';
import { FilterValue, filterValue } from '../core/filter-value';
import { DeepReadonly } from '../core/read-only';
import { ListRow } from '../preparations/preparation-list-rules';
import { BrewListRow, BrewSegment } from './brew-list-rules';
import { SearchFacet } from './brew-search-rules';

/**
 * The brew list of V5 (T1–T3) as pure functions: one list of the current
 * brews with the archive as a filter, its archived hits of a search apart,
 * and the one sheet "Sort and filter" over the stored filter and sort.
 */

export type BrewShow = 'active' | 'archive';

/** What the list shows of the brews found by the filter and the search. */
export interface BrewListView {
  readonly items: readonly BrewListRow[];
  /** Archived hits of a search, under the heading "In the archive". */
  readonly archiveHits: readonly BrewListRow[];
  /** Archived brews that match the filter and the search. */
  readonly archived: number;
  /** For the status "4 of 312 brews". */
  readonly shown: number;
  readonly total: number;
}

/** The sheet "Sort and filter" of the brews, in the form of the sheet. */
export interface BrewFilterState {
  readonly sort: string;
  readonly reversed: boolean;
  /** The states ticked under "Filter": favourite, best brew, graph. */
  readonly only: readonly string[];
  readonly picked: readonly string[];
  /** The values chosen of each property, by its key (`BREW_FACETS`). */
  readonly facets?: Readonly<Record<string, readonly string[]>>;
  /** The part shown: the current brews ("open") or the archive. */
  readonly segment?: string;
  /** The rating range; 0 below takes the unrated brews along. */
  readonly range?: { readonly lower: number; readonly upper: number };
}

/** The properties of the sheet, each a list of uuids of the stored filter. */
export const BREW_FACETS = [
  'bean',
  'method_of_preparation',
  'method_of_preparation_tools',
  'mill',
  'water',
  'profiles',
] as const;

export type BrewFacet = (typeof BREW_FACETS)[number];

/**
 * The states under "Filter", in their order, with the field they set; they
 * narrow the current brews and the archive alike.
 */
export const BREW_STATES = ['favourite', 'best_brew', 'chart_data'] as const;

/** The filter of a new installation: nothing left out. */
export function defaultBrewFilter(maxRating: number): IBrewPageFilter {
  return {
    mill: [],
    bean: [],
    method_of_preparation: [],
    method_of_preparation_tools: [],
    water: [],
    favourite: false,
    best_brew: false,
    chart_data: false,
    profiles: [],
    rating: { upper: maxRating, lower: -1 },
  };
}

/**
 * The list for the brews `found` of each segment (filtered, sorted and
 * searched) and `counts` of all brews. Where the settings hide the archive
 * (`archive` false) it neither shows nor counts.
 */
export function brewListView(
  found: Readonly<Record<BrewSegment, readonly BrewListRow[]>>,
  counts: Readonly<Record<BrewSegment, number>>,
  query: string,
  show: BrewShow,
  archive: boolean,
): BrewListView {
  const items = show === 'archive' && archive ? found.archive : found.open;
  const archiveHits =
    archive && show === 'active' && query.trim() !== '' ? found.archive : [];
  return {
    items,
    archiveHits,
    archived: archive ? found.archive.length : 0,
    shown: items.length + archiveHits.length,
    total: counts.open + (archive ? counts.archive : 0),
  };
}

/**
 * The rows of the list: the cards, then the archived hits of a search under
 * their head, else at the end the row "Archive · 12 brews", which counts with
 * the same filters and is left out without an archived match (V5 T3). Where
 * the filters (`filtered`) leave no current brew, the empty list says what
 * the archive holds instead of the row. Sorted by date (`byDate`), the
 * current brews come under heads of their days.
 */
export function brewListRows(
  view: BrewListView,
  query: string,
  show: BrewShow,
  archive: boolean,
  filtered: boolean,
  byDate = false,
): BrewRow[] {
  const card = (item: BrewListRow): BrewRow => ({
    kind: 'card',
    key: item.key,
    item,
  });
  const rows: BrewRow[] = byDate
    ? withDayHeads(view.items)
    : view.items.map(card);
  // Added in place: a list of 30,000 brews is not copied again.
  if (view.archiveHits.length > 0) {
    rows.push(
      {
        kind: 'archiveHead',
        key: 'archive-head',
        count: view.archiveHits.length,
      },
      ...view.archiveHits.map(card),
    );
  } else if (
    archive &&
    show === 'active' &&
    query.trim() === '' &&
    view.archived > 0 &&
    (rows.length > 0 || !filtered)
  ) {
    rows.push({ kind: 'archiveRow', key: 'archive-row', count: view.archived });
  }
  return rows;
}

/** Whether the rating range leaves out a brew: the whole scale with unrated does not. */
export function ratingNarrows(
  rating: DeepReadonly<IBrewPageFilter['rating']> | undefined,
  maxRating: number,
): boolean {
  return !!rating && (rating.lower !== -1 || rating.upper !== maxRating);
}

export type BrewFilterKind = 'state' | BrewFacet | 'rating';

/**
 * The values that narrow the list, one chip each: the states ticked, the
 * archive among them, each value of each property, the rating range. Tools
 * narrow only with a method.
 */
export function brewFilterValues(
  filter: DeepReadonly<IBrewPageFilter>,
  show: BrewShow,
  maxRating: number,
): FilterValue<BrewFilterKind>[] {
  const ticked: Record<(typeof BREW_STATES)[number], boolean> = {
    favourite: filter.favourite,
    best_brew: filter.best_brew,
    chart_data: filter.chart_data,
  };
  const withMethod = filter.method_of_preparation.length > 0;
  return [
    ...BREW_STATES.filter((state) => ticked[state]).map((state) =>
      filterValue<BrewFilterKind>('state', state),
    ),
    ...(show === 'archive'
      ? [filterValue<BrewFilterKind>('state', 'archive')]
      : []),
    ...BREW_FACETS.filter(
      (facet) => facet !== 'method_of_preparation_tools' || withMethod,
    ).flatMap((facet) =>
      [...new Set(filter[facet] ?? [])].map((value) =>
        filterValue<BrewFilterKind>(facet, value),
      ),
    ),
    ...(ratingNarrows(filter.rating, maxRating)
      ? [filterValue<BrewFilterKind>('rating')]
      : []),
  ];
}

/** The filters set, as many as there are chips. */
export function brewFilterCount(
  filter: DeepReadonly<IBrewPageFilter>,
  show: BrewShow,
  maxRating: number,
): number {
  return brewFilterValues(filter, show, maxRating).length;
}

/**
 * Filter and archive state without the value of the chip `key`. Without a
 * method left the tools go too, as they narrow only with one.
 */
export function withoutBrewFilterValue(
  filter: DeepReadonly<IBrewPageFilter>,
  show: BrewShow,
  maxRating: number,
  key: string,
): { filter: IBrewPageFilter; show: BrewShow } {
  const chip = brewFilterValues(filter, show, maxRating).find(
    (one) => one.key === key,
  );
  const next = structuredClone(filter) as IBrewPageFilter;
  if (chip?.kind === 'state' && chip.value !== 'archive') {
    next[chip.value as 'favourite' | 'best_brew' | 'chart_data'] = false;
  } else if (chip?.kind === 'rating') {
    next.rating = defaultBrewFilter(maxRating).rating;
  } else if (chip && chip.kind !== 'state') {
    next[chip.kind] = next[chip.kind].filter((value) => value !== chip.value);
    if (next.method_of_preparation.length === 0) {
      next.method_of_preparation_tools = [];
    }
  }
  return {
    filter: next,
    show: chip?.key === 'state:archive' ? 'active' : show,
  };
}

/** The filter with the values of a chosen suggestion added to their field. */
export function withSuggestion(
  filter: DeepReadonly<IBrewPageFilter>,
  facet: SearchFacet,
  uuids: readonly string[],
): IBrewPageFilter {
  const plain = structuredClone(filter) as IBrewPageFilter;
  plain[facet] = [...new Set([...plain[facet], ...uuids])];
  return plain;
}

/** Dates and ratings show the newest and the best first, names A to Z. */
const NEWEST_FIRST: readonly string[] = [
  BREW_SORT_AFTER.BREW_DATE,
  BREW_SORT_AFTER.RATING,
];

function forward(after: string): BREW_SORT_ORDER {
  return NEWEST_FIRST.includes(after)
    ? BREW_SORT_ORDER.DESCENDING
    : BREW_SORT_ORDER.ASCENDING;
}

/** The stored filter, sort and archive state as the sheet shows them. */
export function toBrewFilterState(
  filter: DeepReadonly<IBrewPageFilter>,
  sort: DeepReadonly<IBrewPageSort>,
  show: BrewShow,
  maxRating: number,
): BrewFilterState {
  const after =
    sort.sort_after === BREW_SORT_AFTER.UNKOWN
      ? BREW_SORT_AFTER.BREW_DATE
      : sort.sort_after;
  const ticked: Record<(typeof BREW_STATES)[number], boolean> = {
    favourite: filter.favourite,
    best_brew: filter.best_brew,
    chart_data: filter.chart_data,
  };
  const { rating } = filter;
  return {
    sort: after,
    reversed:
      sort.sort_order !== BREW_SORT_ORDER.UNKOWN &&
      sort.sort_order !== forward(after),
    only: BREW_STATES.filter((state) => ticked[state]),
    picked: [],
    facets: Object.fromEntries(
      BREW_FACETS.map((facet) => [facet, [...(filter[facet] ?? [])]]),
    ),
    segment: show === 'archive' ? 'archive' : 'open',
    range: {
      lower: Math.max(rating?.lower ?? 0, 0),
      upper: rating?.upper ?? maxRating,
    },
  };
}

/**
 * What the sheet chose, as filter, sort and archive state to store. Tools
 * narrow only with a method (`matchesFilter`): tools chosen without one bring
 * their methods (`methodOf`), so the choice is never dropped in silence.
 */
export function fromBrewFilterState(
  state: BrewFilterState,
  maxRating: number,
  methodOf: (tool: string) => string | undefined = () => undefined,
): { filter: IBrewPageFilter; sort: IBrewPageSort; show: BrewShow } {
  const filter = defaultBrewFilter(maxRating);
  for (const facet of BREW_FACETS) {
    filter[facet] = [...(state.facets?.[facet] ?? [])];
  }
  if (filter.method_of_preparation.length === 0) {
    filter.method_of_preparation = [
      ...new Set(
        filter.method_of_preparation_tools
          .map(methodOf)
          .filter((method): method is string => !!method),
      ),
    ];
  }
  if (filter.method_of_preparation.length === 0) {
    filter.method_of_preparation_tools = [];
  }
  for (const state_ of ['favourite', 'best_brew', 'chart_data'] as const) {
    filter[state_] = state.only.includes(state_);
  }
  if (state.range) {
    // The ratings are 0 and up, so 0 below is the stored "whole scale" -1.
    const { lower, upper } = state.range;
    filter.rating = { lower: lower > 0 ? lower : -1, upper };
  }
  const after = state.sort as BREW_SORT_AFTER;
  const order = forward(after);
  return {
    filter,
    sort: {
      sort_after: after,
      sort_order: state.reversed
        ? order === BREW_SORT_ORDER.ASCENDING
          ? BREW_SORT_ORDER.DESCENDING
          : BREW_SORT_ORDER.ASCENDING
        : order,
    },
    show: state.segment === 'archive' ? 'archive' : 'active',
  };
}

/** The heads above the first card of a day: its month at a change, and the day. */
export interface BrewDayHeads {
  /** The month at a change of month; `first` only read out. */
  readonly month?: { readonly first: boolean };
  /** The brews of the day. */
  readonly count: number;
  /** When the first brew of the day was made, in seconds. */
  readonly at: number;
}

/**
 * A card of the brew list. Sorted by date it shows only its time, and the
 * first card of a day carries the heads above it in its row: a head of its
 * own would be an item of the list for a screen reader and for the size of
 * the list, without a control.
 */
export type BrewCardRow = Extract<ListRow<BrewListRow>, { kind: 'card' }> & {
  readonly timeOnly?: boolean;
  readonly heads?: BrewDayHeads;
};

export type BrewRow =
  BrewCardRow | Exclude<ListRow<BrewListRow>, { kind: 'card' }>;

/**
 * The cards of `items` for a list sorted by date: each shows only its
 * time, and the first of a day carries the head of its day with the count,
 * and at a change of month the month. The day and month come with each row
 * (`local`), so no time is worked out here. A brew without a time (sorted
 * last) keeps its date and gets no head.
 */
export function withDayHeads(items: readonly BrewListRow[]): BrewCardRow[] {
  const rows: BrewCardRow[] = [];
  let month = '';
  let day = '';
  let heads:
    { count: number; at: number; month?: { first: boolean } } | undefined;
  for (const item of items) {
    const { local, time } = item;
    if (local === undefined || time === undefined) {
      rows.push({ kind: 'card', key: item.key, item });
      continue;
    }
    if (local.day !== day || !heads) {
      // Counted on while the day lasts; no row is copied.
      heads = {
        count: 1,
        at: time,
        month: local.month !== month ? { first: month === '' } : undefined,
      };
      day = local.day;
      month = local.month;
      rows.push({ kind: 'card', key: item.key, item, timeOnly: true, heads });
    } else {
      heads.count++;
      rows.push({ kind: 'card', key: item.key, item, timeOnly: true });
    }
  }
  return rows;
}
