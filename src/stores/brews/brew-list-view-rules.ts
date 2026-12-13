import { BREW_SORT_AFTER } from '../../enums/brews/brewSortAfter';
import { BREW_SORT_ORDER } from '../../enums/brews/brewSortOrder';
import { IBrewPageFilter } from '../../interfaces/brew/iBrewPageFilter';
import { IBrewPageSort } from '../../interfaces/brew/iBrewPageSort';
import { DeepReadonly } from '../core/read-only';
import { textField } from '../core/stored-entry-fields';
import { ListRow } from '../preparations/preparation-list-rules';
import { BrewListRow, BrewSegment } from './brew-list-rules';
import { NamedEntry, SearchFacet } from './brew-search-rules';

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
  /** The states ticked under "Filter": favourite, best brew, graph, archive. */
  readonly only: readonly string[];
  readonly picked: readonly string[];
  /** The values chosen of each property, by its key (`BREW_FACETS`, rating). */
  readonly facets?: Readonly<Record<string, readonly string[]>>;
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

/** The states under "Filter", in their order, with the field they set. */
export const BREW_STATES = [
  'favourite',
  'best_brew',
  'chart_data',
  'archive',
] as const;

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
 * the archive holds instead of the row.
 */
export function brewListRows(
  view: BrewListView,
  query: string,
  show: BrewShow,
  archive: boolean,
  filtered: boolean,
): ListRow<BrewListRow>[] {
  const card = (item: BrewListRow): ListRow<BrewListRow> => ({
    kind: 'card',
    key: item.key,
    item,
  });
  const rows = view.items.map(card);
  if (view.archiveHits.length > 0) {
    return [
      ...rows,
      {
        kind: 'archiveHead',
        key: 'archive-head',
        count: view.archiveHits.length,
      },
      ...view.archiveHits.map(card),
    ];
  }
  return archive &&
    show === 'active' &&
    query.trim() === '' &&
    view.archived > 0 &&
    (rows.length > 0 || !filtered)
    ? [
        ...rows,
        { kind: 'archiveRow', key: 'archive-row', count: view.archived },
      ]
    : rows;
}

/** Whether the rating range leaves out a brew: the whole scale with unrated does not. */
export function ratingNarrows(
  rating: DeepReadonly<IBrewPageFilter['rating']> | undefined,
  maxRating: number,
): boolean {
  return !!rating && (rating.lower !== -1 || rating.upper !== maxRating);
}

/** The filters set, each property and each state once; the number of the filter line. */
export function brewFilterCount(
  filter: DeepReadonly<IBrewPageFilter>,
  show: BrewShow,
  maxRating: number,
): number {
  const facets = BREW_FACETS.filter(
    (facet) =>
      (filter[facet]?.length ?? 0) > 0 &&
      // Tools narrow only with a method.
      (facet !== 'method_of_preparation_tools' ||
        filter.method_of_preparation.length > 0),
  ).length;
  const states = [filter.favourite, filter.best_brew, filter.chart_data].filter(
    Boolean,
  ).length;
  return (
    facets +
    states +
    Number(ratingNarrows(filter.rating, maxRating)) +
    Number(show === 'archive')
  );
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
    archive: show === 'archive',
  };
  const { rating } = filter;
  return {
    sort: after,
    reversed:
      sort.sort_order !== BREW_SORT_ORDER.UNKOWN &&
      sort.sort_order !== forward(after),
    only: BREW_STATES.filter((state) => ticked[state]),
    picked: [],
    facets: {
      ...Object.fromEntries(
        BREW_FACETS.map((facet) => [facet, [...(filter[facet] ?? [])]]),
      ),
      // A narrowing range is one value "lower:upper", kept as stored.
      rating: ratingNarrows(rating, maxRating)
        ? [`${rating.lower}:${rating.upper}`]
        : [],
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
  const [rating] = state.facets?.rating ?? [];
  if (rating) {
    const [lower, upper] = rating.split(':').map(Number);
    filter.rating = { lower, upper };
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
    show: state.only.includes('archive') ? 'archive' : 'active',
  };
}

/**
 * The values a property of the filter offers: the current entries by name,
 * as their lists show them; the filter of before left the archived ones out
 * as well.
 */
export function choosableOptions(
  entries: readonly NamedEntry[],
): { readonly value: string; readonly label: string }[] {
  return entries
    .filter((entry) => entry.finished !== true)
    .map((entry) => ({
      value: entry.config.uuid,
      label: textField(entry, 'name'),
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
}
