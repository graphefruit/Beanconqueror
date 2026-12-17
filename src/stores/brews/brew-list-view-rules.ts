import { BREW_SORT_AFTER } from '../../enums/brews/brewSortAfter';
import { BREW_SORT_ORDER } from '../../enums/brews/brewSortOrder';
import { IBrewPageFilter } from '../../interfaces/brew/iBrewPageFilter';
import { IBrewPageSort } from '../../interfaces/brew/iBrewPageSort';
import { FilterValue, filterValue } from '../core/filter-value';
import {
  isStartStates,
  shownStates,
  StateHead,
  underStateHeads,
  withoutState,
} from '../core/list-states';
import { DeepReadonly } from '../core/read-only';
import { ListRow } from '../preparations/preparation-list-rules';
import { BrewListRow, BrewSegment } from './brew-list-rules';
import { SearchFacet } from './brew-search-rules';

/**
 * The brew list as pure functions: the open and the archived brews shown
 * together as ticked, each under a head while both show, and the one sheet
 * "Sort and filter" over the stored filter and sort.
 */

/** The states of a brew in the order of their groups in the list. */
export const BREW_SHOW: readonly BrewSegment[] = ['open', 'archive'];

/** What the list shows while nothing else is chosen: the open brews. */
export const BREW_START: readonly BrewSegment[] = ['open'];

/** What the list shows of the brews found by the filter and the search. */
export interface BrewListView {
  /** The brews shown of each state; none of a state not shown. */
  readonly items: Readonly<Record<BrewSegment, readonly BrewListRow[]>>;
  /** Archived brews that match the filter and the search but do not show. */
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
  /** The states ticked under "Show": open, archived. */
  readonly show?: readonly string[];
  readonly picked: readonly string[];
  /** The values chosen of each property, by its key (`BREW_FACETS`). */
  readonly facets?: Readonly<Record<string, readonly string[]>>;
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
 * narrow the open and the archived brews alike.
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
 * The states the list shows: those ticked, both with a search; the archive
 * only where the settings show it (`archive`).
 */
export function brewStatesShown(
  query: string,
  states: readonly BrewSegment[],
  archive: boolean,
): BrewSegment[] {
  const showing = query.trim() !== '' ? BREW_SHOW : states;
  return BREW_SHOW.filter(
    (state) => showing.includes(state) && (state !== 'archive' || archive),
  );
}

/**
 * The list for the brews `found` of each state (filtered, sorted and
 * searched) and `counts` of all brews: the states ticked show, a search
 * finds in both. Where the settings hide the archive (`archive` false) it
 * neither shows nor counts.
 */
export function brewListView(
  found: Readonly<Record<BrewSegment, readonly BrewListRow[]>>,
  counts: Readonly<Record<BrewSegment, number>>,
  query: string,
  states: readonly BrewSegment[],
  archive: boolean,
): BrewListView {
  const showing = brewStatesShown(query, states, archive);
  const shows = (state: BrewSegment) => showing.includes(state);
  const items = {
    open: shows('open') ? found.open : [],
    archive: shows('archive') ? found.archive : [],
  };
  return {
    items,
    archived: archive && !shows('archive') ? found.archive.length : 0,
    shown: items.open.length + items.archive.length,
    total: counts.open + (archive ? counts.archive : 0),
  };
}

/**
 * The rows of the list: the cards of each state, under the head of their
 * state while both show; with the archive not shown the row "Archive · 12
 * brews" at the end, which counts with the same filters and is left out
 * without an archived match. Where the filters (`filtered`) leave no open
 * brew, the empty list says what the archive holds instead of the row.
 * Sorted by date (`byDate`), the brews of each state come under heads of
 * their days.
 */
export function brewListRows(
  view: BrewListView,
  filtered: boolean,
  byDate = false,
): BrewRow[] {
  const cards = (items: readonly BrewListRow[]): BrewCardRow[] =>
    byDate
      ? withDayHeads(items)
      : items.map((item) => ({ kind: 'card', key: item.key, item }));
  const { open, archive } = view.items;
  const rows: BrewRow[] = underStateHeads(
    { open: cards(open), archive: cards(archive) },
    BREW_SHOW,
    { open: open.length, archive: archive.length },
  );
  if (view.archived > 0 && (rows.length > 0 || !filtered)) {
    // Added in place: a list of 30,000 brews is not copied again.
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
 * The values that narrow the list, one chip each: the states ticked under
 * "Filter", each state shown unless only the open brews show, each value of
 * each property, the rating range. Tools narrow only with a method.
 */
export function brewFilterValues(
  filter: DeepReadonly<IBrewPageFilter>,
  states: readonly BrewSegment[],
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
    ...(isStartStates(states, BREW_START) ? [] : states).map((state) =>
      filterValue<BrewFilterKind>('state', state),
    ),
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
  states: readonly BrewSegment[],
  maxRating: number,
): number {
  return brewFilterValues(filter, states, maxRating).length;
}

/**
 * Filter and states without the value of the chip `key`; the last state
 * goes back to the open brews. Without a method left the tools go too, as
 * they narrow only with one.
 */
export function withoutBrewFilterValue(
  filter: DeepReadonly<IBrewPageFilter>,
  states: readonly BrewSegment[],
  maxRating: number,
  key: string,
): { filter: IBrewPageFilter; states: BrewSegment[] } {
  const chip = brewFilterValues(filter, states, maxRating).find(
    (one) => one.key === key,
  );
  const next = structuredClone(filter) as IBrewPageFilter;
  const shownState =
    chip?.kind === 'state' && BREW_SHOW.some((one) => one === chip.value);
  if (chip?.kind === 'state' && !shownState) {
    next[chip.value as (typeof BREW_STATES)[number]] = false;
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
    states: shownState
      ? withoutState(states, chip.value, BREW_START)
      : [...states],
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

/** The stored filter and sort and the states shown as the sheet shows them. */
export function toBrewFilterState(
  filter: DeepReadonly<IBrewPageFilter>,
  sort: DeepReadonly<IBrewPageSort>,
  states: readonly BrewSegment[],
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
  // A scale lowered since the filter was stored would leave the range beyond it.
  const upper = Math.min(filter.rating?.upper ?? maxRating, maxRating);
  const lower = Math.min(Math.max(filter.rating?.lower ?? 0, 0), upper);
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
    show: [...states],
    range: { lower, upper },
  };
}

/**
 * What the sheet chose, as filter and sort to store and the states to show
 * of those `offered`. Tools narrow only with a method (`matchesFilter`):
 * tools chosen without one bring their methods (`methodOf`), so the choice
 * is never dropped in silence.
 */
export function fromBrewFilterState(
  state: BrewFilterState,
  maxRating: number,
  methodOf: (tool: string) => string | undefined = () => undefined,
  offered: readonly BrewSegment[] = BREW_SHOW,
): { filter: IBrewPageFilter; sort: IBrewPageSort; states: BrewSegment[] } {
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
    states: shownStates(
      (state.show ?? []) as BrewSegment[],
      offered,
      BREW_SHOW,
      BREW_START,
    ),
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
  /** The first card of a state, while both show: the head of its state. */
  readonly head?: StateHead<BrewSegment>;
};

export type BrewRow =
  BrewCardRow | Extract<ListRow<BrewListRow>, { kind: 'archiveRow' }>;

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
