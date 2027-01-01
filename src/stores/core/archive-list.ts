import { nameMatches } from './name-match';

/**
 * The rows of an equipment list with its archive as a state: the
 * grinders and the waters. Pure functions of store data.
 */

/** What the list shows: the current or the archived entries. */
export type ListSegment = 'open' | 'archive';

/** The key of the row that leads to the archive. */
export const ARCHIVE_ROW_KEY = 'archive-row';

interface Named {
  readonly name?: string;
  readonly config: { readonly uuid: string };
}

/** The groups of a list, e.g. what its entries are for: a filter, or the sections it shows. */
export interface ListGroups<T> {
  /** The title of the filter, a translation key. */
  readonly title: string;
  /** Each group with the translation key of its name. */
  readonly options: readonly {
    readonly value: string;
    readonly label: string;
  }[];
  /** The value of the group `entry` is in. */
  readonly valueOf: (entry: T) => string;
  /** The list shows the groups as sections, in the order of `options`. */
  readonly asSections?: true;
}

/**
 * A row of the list: an entry, the head of a section or of the archived hits,
 * or the way to the archive.
 */
export type ListRow<T> =
  | { readonly kind: 'card'; readonly key: string; readonly entry: T }
  | {
      readonly kind: 'group';
      readonly key: string;
      /** The translation key of the name of the group. */
      readonly label: string;
      readonly count: number;
    }
  | {
      readonly kind: 'archiveHead' | 'archiveRow';
      readonly key: string;
      readonly count: number;
    };

/** The entries whose name has a word starting with `query`. */
export function nameMatching<T extends { readonly name?: string }>(
  entries: readonly T[],
  query: string,
): readonly T[] {
  return query.trim() === ''
    ? entries
    : entries.filter((entry) => nameMatches(entry.name ?? '', query));
}

/** The entries of the groups `picked`; all while none is picked. */
export function inGroups<T>(
  entries: readonly T[],
  groups: ListGroups<T> | undefined,
  picked: readonly string[],
): readonly T[] {
  return groups && picked.length > 0
    ? entries.filter((entry) => picked.includes(groups.valueOf(entry)))
    : entries;
}

/**
 * `entries` in the order of their groups, those of a group as they were. An
 * entry of no known group comes first, so it stands under no head.
 */
export function byGroup<T>(entries: readonly T[], groups: ListGroups<T>): T[] {
  const place = (entry: T) => {
    const value = groups.valueOf(entry);
    return groups.options.findIndex((option) => option.value === value);
  };
  return [...entries].sort((a, b) => place(a) - place(b));
}

function cards<T extends Named>(entries: readonly T[]): ListRow<T>[] {
  return entries.map((entry) => ({
    kind: 'card',
    key: entry.config.uuid,
    entry,
  }));
}

/** The rows of `entries` in the order of `byGroup`, with a head above each group. */
function underGroupHeads<T extends Named>(
  entries: readonly T[],
  groups: ListGroups<T>,
): ListRow<T>[] {
  const known = groups.options.flatMap(({ value, label }): ListRow<T>[] => {
    const own = inGroups(entries, groups, [value]);
    return own.length > 0
      ? [
          { kind: 'group', key: `group-${value}`, label, count: own.length },
          ...cards(own),
        ]
      : [];
  });
  const values = groups.options.map((option) => option.value);
  const stray = entries.filter(
    (entry) => !values.includes(groups.valueOf(entry)),
  );
  return [...cards(stray), ...known];
}

/**
 * The rows for the entries found by `query`: the current ones, ending with
 * the row of the archive while there is one and `archive` shows it (an empty
 * list leads there by a button of its own); while
 * searching, the archived hits under their head instead, as the search finds
 * every entry. The archive alone: its chip under the search names
 * it. With `sections` the entries of the segment stand under the head of
 * their group, the archived hits only under their own.
 */
export function archiveListRows<T extends Named>(
  lists: Readonly<Record<ListSegment, readonly T[]>>,
  segment: ListSegment,
  query: string,
  archive: boolean,
  sections?: ListGroups<T>,
): ListRow<T>[] {
  const found = nameMatching(lists[segment], query);
  const shown = sections ? underGroupHeads(found, sections) : cards(found);
  if (segment !== 'open' || !archive) {
    return shown;
  }
  if (query.trim() !== '') {
    const hits = nameMatching(lists.archive, query);
    return hits.length > 0
      ? [
          ...shown,
          { kind: 'archiveHead', key: 'archive-head', count: hits.length },
          ...cards(hits),
        ]
      : shown;
  }
  const count = lists.archive.length;
  return count > 0 && shown.length > 0
    ? [...shown, { kind: 'archiveRow', key: ARCHIVE_ROW_KEY, count }]
    : shown;
}
