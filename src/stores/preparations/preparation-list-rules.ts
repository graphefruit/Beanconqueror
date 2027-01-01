import { PREPARATION_SEGMENT } from '../../enums/preparations/preparationSegment';
import { PREPARATION_SORT_AFTER } from '../../enums/preparations/preparationSortAfter';
import { PREPARATION_SORT_ORDER } from '../../enums/preparations/preparationSortOrder';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../enums/preparations/preparationTypes';
import { IPreparationPageSort } from '../../interfaces/preparation/iPreparationPageSort';
import type { EquipmentUsage } from '../brews/brew-usage-rules';
import { usageComparator } from '../brews/usage-sort';
import { preparationCounts, preparationView } from './preparation-rules';
import { styleOf } from './preparation-type-rules';

/**
 * The method list with its search and its sheet "Sort and filter", as pure
 * functions of the methods, their usage and the state of the list.
 */

export type ListShow = 'active' | 'archive';
export type ListSort = 'lastUsed' | 'name' | 'style' | 'brews';

export interface PreparationListState {
  readonly query: string;
  readonly show: ListShow;
  readonly sort: ListSort;
  /** Against the order of the sort: oldest, Z to A, fewest first. */
  readonly reversed: boolean;
  /** Only methods of these styles; all for none. */
  readonly styles: readonly PREPARATION_STYLE_TYPE[];
}

export const DEFAULT_LIST_STATE: PreparationListState = {
  query: '',
  show: 'active',
  sort: 'lastUsed',
  reversed: false,
  styles: [],
};

interface ListItem {
  readonly name: string;
  readonly note: string;
  readonly type: PREPARATION_TYPES;
  readonly style_type: PREPARATION_STYLE_TYPE;
  readonly finished: boolean;
  readonly config: { readonly uuid: string };
}

/** What the list shows. */
export interface PreparationList<P> {
  readonly items: P[];
  /** Archived hits of a search, under the heading "In the archive". */
  readonly archiveHits: P[];
  /** Archived methods that match the search and the filters. */
  readonly archived: number;
  readonly counts: { active: number; archive: number };
  /** For the status "3 of 11 methods". */
  readonly shown: number;
  readonly total: number;
}

/** The styles in the order of the list and of its filter. */
export const STYLE_ORDER: readonly PREPARATION_STYLE_TYPE[] = [
  PREPARATION_STYLE_TYPE.POUR_OVER,
  PREPARATION_STYLE_TYPE.FULL_IMMERSION,
  PREPARATION_STYLE_TYPE.ESPRESSO,
  PREPARATION_STYLE_TYPE.PERCOLATION,
];

/** A stored sort that keeps the given order. */
export const NO_SORT = {
  sort_after: PREPARATION_SORT_AFTER.UNKNOWN,
  sort_order: PREPARATION_SORT_ORDER.UNKNOWN,
};

function comparator<P extends ListItem>(
  sort: ListSort,
  usage: ReadonlyMap<string, EquipmentUsage>,
): (a: P, b: P) => number {
  if (sort !== 'style') {
    return usageComparator<P>(sort, usage);
  }
  return (a, b) =>
    STYLE_ORDER.indexOf(styleOf(a)) - STYLE_ORDER.indexOf(styleOf(b)) ||
    a.name.localeCompare(b.name);
}

/**
 * The list for `state`: the methods it shows, sorted, and with a search
 * while only current ones show, the archived hits apart. Search finds the
 * name, note or type as the page always did.
 */
export function preparationList<P extends ListItem>(
  preparations: readonly P[],
  usage: ReadonlyMap<string, EquipmentUsage>,
  state: PreparationListState,
): PreparationList<P> {
  const counts = preparationCounts(preparations);
  const hits = [PREPARATION_SEGMENT.OPEN, PREPARATION_SEGMENT.ARCHIVE]
    .flatMap((segment) =>
      preparationView(segment, preparations, state.query, NO_SORT),
    )
    .filter(
      (item) =>
        state.styles.length === 0 || state.styles.includes(styleOf(item)),
    );
  const compare = comparator<P>(state.sort, usage);
  const sorted = hits.sort((a, b) =>
    state.reversed ? compare(b, a) : compare(a, b),
  );
  const searching = state.query.trim() !== '';
  // A damaged archive mark counts as current, as on the page today.
  const archived = sorted.filter((item) => item.finished === true);
  const items =
    state.show === 'archive'
      ? archived
      : sorted.filter((item) => item.finished !== true);
  const archiveHits = searching && state.show === 'active' ? archived : [];
  return {
    items,
    archiveHits,
    archived: archived.length,
    counts: { active: counts.open, archive: counts.archive },
    shown: items.length + archiveHits.length,
    total: preparations.length,
  };
}

/**
 * The methods in the order of the list with the stored sort of its current
 * methods, the archived ones after them: the order of the brew form's
 * chooser.
 */
export function inListOrder<P extends ListItem>(
  preparations: readonly P[],
  usage: ReadonlyMap<string, EquipmentUsage>,
  stored: Readonly<IPreparationPageSort> | undefined,
): P[] {
  const current = preparationList(preparations, usage, {
    ...DEFAULT_LIST_STATE,
    ...listSortOf(stored),
  }).items;
  return [...current, ...preparations.filter((p) => !current.includes(p))];
}

/**
 * The method a new brew starts with when it takes none of the last brew: the
 * first current one of the list in its stored sort.
 */
export function firstOfList<P extends ListItem>(
  preparations: readonly P[],
  usage: ReadonlyMap<string, EquipmentUsage>,
  stored: Readonly<IPreparationPageSort> | undefined,
): P | undefined {
  return inListOrder(preparations, usage, stored).find(
    (preparation) => preparation.finished !== true,
  );
}

/** The number on the button "Sort and filter": the archive and each style, as their chips. */
export function filterCount(state: PreparationListState): number {
  return activeChips(state).length;
}

/** The row "Archive · 4 methods" ends the list of current methods without search. */
export function showsArchiveRow(
  state: PreparationListState,
  counts: { readonly archive: number },
): boolean {
  return (
    state.show === 'active' && state.query.trim() === '' && counts.archive > 0
  );
}

/**
 * Back while the archive shows goes back to the current methods
 * first; undefined when back leaves the page.
 */
export function afterBack(
  state: PreparationListState,
): PreparationListState | undefined {
  return state.show === 'active' ? undefined : { ...state, show: 'active' };
}

/** The card in place of an empty list. */
export interface EmptyList {
  readonly text: string;
  readonly note: string;
  /** What its button does; none without. */
  readonly button: 'add' | 'search' | 'filters' | undefined;
  readonly action: string;
  /** "Show archive", or ''. */
  readonly second: string;
  readonly live: boolean;
}

/** A row of the list: a card, the head of the archived hits, the archive row. */
export type ListRow<P> =
  | {
      readonly kind: 'card';
      readonly key: string;
      readonly item: P;
    }
  | {
      readonly kind: 'archiveHead';
      readonly key: string;
      readonly count: number;
    }
  | {
      readonly kind: 'archiveRow';
      readonly key: string;
      readonly count: number;
    };

/**
 * The method a wide tablet shows beside the list: the chosen one while
 * a card of the list holds it, else the first card.
 */
export function paneChoice<P>(
  rows: readonly ListRow<P>[],
  chosen: string | null,
): P | undefined {
  const cards = rows.filter((row) => row.kind === 'card');
  return (cards.find((row) => row.key === chosen) ?? cards[0])?.item;
}

/**
 * The rows of `list`: its cards, then the archived hits of a search under
 * their head, else the archive row. Without `archive` (hidden in the
 * settings) neither shows. Without a current method the empty list leads to
 * the archive, or says what it holds, instead of the row.
 */
export function listRows<P extends ListItem>(
  list: PreparationList<P>,
  state: PreparationListState,
  archive: boolean,
): ListRow<P>[] {
  const card = (item: P): ListRow<P> => ({
    kind: 'card',
    key: item.config.uuid,
    item,
  });
  const rows = list.items.map(card);
  if (!archive) {
    return rows;
  }
  if (list.archiveHits.length > 0) {
    const head: ListRow<P> = {
      kind: 'archiveHead',
      key: 'archive-head',
      count: list.archiveHits.length,
    };
    return [...rows, head, ...list.archiveHits.map(card)];
  }
  return showsArchiveRow(state, list.counts) && rows.length > 0
    ? [
        ...rows,
        { kind: 'archiveRow', key: 'archive-row', count: list.counts.archive },
      ]
    : rows;
}

/** "4 of 11 methods" shows while a search, the archive or a filter narrows the list. */
export function showsListStatus(state: PreparationListState): boolean {
  return (
    state.query.trim() !== '' ||
    state.show !== DEFAULT_LIST_STATE.show ||
    state.styles.length > 0
  );
}

/** A chip under the search that names what narrows the list; removing it undoes that. */
export interface ListChip {
  /** "show", or "style:" and the style. */
  readonly key: string;
  /** The translation key of the words of the chip. */
  readonly label: string;
}

const SHOW_KEYS: Record<ListShow, string> = {
  active: 'PREPARATION_LIST_SHOW_ACTIVE',
  archive: 'PREPARATION_LIST_SHOW_ARCHIVE',
};

/** The words for what the list shows: current or archive. */
export function showKey(show: ListShow): string {
  return SHOW_KEYS[show];
}

/** The translation key of a style. */
export function styleKey(style: PREPARATION_STYLE_TYPE): string {
  return `PREPARATION_STYLE_${style.replace(' ', '_')}`;
}

const STYLE = 'style:';

/** The chips of `state`: the archive, then one for each chosen style. */
export function activeChips(state: PreparationListState): ListChip[] {
  return [
    ...(state.show !== DEFAULT_LIST_STATE.show
      ? [{ key: 'show', label: showKey(state.show) }]
      : []),
    ...state.styles.map((style) => ({
      key: STYLE + style,
      label: styleKey(style),
    })),
  ];
}

/** `state` without what the chip `key` names. */
export function withoutChip(
  state: PreparationListState,
  key: string,
): PreparationListState {
  return key === 'show'
    ? { ...state, show: DEFAULT_LIST_STATE.show }
    : {
        ...state,
        styles: state.styles.filter((style) => STYLE + style !== key),
      };
}

const ORDER_KEYS: Record<ListSort, readonly [string, string]> = {
  lastUsed: ['PREPARATION_LIST_ORDER_RECENT', 'PREPARATION_LIST_ORDER_UNUSED'],
  name: ['PREPARATION_LIST_ORDER_AZ', 'PREPARATION_LIST_ORDER_ZA'],
  style: ['PREPARATION_LIST_ORDER_STYLE', 'PREPARATION_LIST_ORDER_STYLE_BACK'],
  brews: ['PREPARATION_LIST_ORDER_MOST', 'PREPARATION_LIST_ORDER_FEWEST'],
};

/** The order in the words of its sort: "Used last first", "Z to A". */
export function orderKey(sort: ListSort, reversed: boolean): string {
  return ORDER_KEYS[sort][reversed ? 1 : 0];
}

/** The sort of the list and its direction. */
export type ListOrder = Pick<PreparationListState, 'sort' | 'reversed'>;

const STORED_SORTS: Partial<Record<PREPARATION_SORT_AFTER, ListSort>> = {
  [PREPARATION_SORT_AFTER.NAME]: 'name',
  [PREPARATION_SORT_AFTER.TYPE]: 'style',
  [PREPARATION_SORT_AFTER.BREWS]: 'brews',
};

/**
 * The sort of the list from the one stored for the current methods; the
 * sort by type of before is the one by style, none is used last first.
 */
export function listSortOf(
  stored: Readonly<IPreparationPageSort> | undefined,
): ListOrder {
  return {
    sort: (stored ? STORED_SORTS[stored.sort_after] : undefined) ?? 'lastUsed',
    reversed: stored?.sort_order === PREPARATION_SORT_ORDER.DESCENDING,
  };
}

/**
 * The sort to store for the list. Used last first stores no field, so the
 * choosers, which read the same setting, keep the stored order.
 */
export function storedSortOf(order: ListOrder): IPreparationPageSort {
  const after =
    (Object.keys(STORED_SORTS) as PREPARATION_SORT_AFTER[]).find(
      (key) => STORED_SORTS[key] === order.sort,
    ) ?? PREPARATION_SORT_AFTER.UNKNOWN;
  const forward =
    after === PREPARATION_SORT_AFTER.UNKNOWN
      ? PREPARATION_SORT_ORDER.UNKNOWN
      : PREPARATION_SORT_ORDER.ASCENDING;
  return {
    sort_after: after,
    sort_order: order.reversed ? PREPARATION_SORT_ORDER.DESCENDING : forward,
  };
}
