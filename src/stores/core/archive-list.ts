import { nameMatches } from './name-match';

/**
 * The rows of an equipment list with its archive as a state (V5 T10): the
 * grinders and the waters. Pure functions of store data.
 */

export type ListSegment = 'open' | 'archive';
/** What the list shows (V4 C6 "Show"): current, archived or all entries. */
export type ListShow = ListSegment | 'all';

/** The key of the row that leads to the archive. */
export const ARCHIVE_ROW_KEY = 'archive-row';

interface Named {
  readonly name?: string;
  readonly config: { readonly uuid: string };
}

/** A row of the list: an entry, the head of archived hits or the way to the archive. */
export type ListRow<T> =
  | { readonly kind: 'card'; readonly key: string; readonly entry: T }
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

/**
 * The rows for the entries found by `query`: the current ones, ending with
 * the row of the archive while there is one and `archive` shows it; while
 * searching, the archived hits under their head instead, as the search finds
 * every entry (V5-11). The archive or all entries alone: their chip under the
 * search names them.
 */
export function archiveListRows<T extends Named>(
  lists: Readonly<Record<ListShow, readonly T[]>>,
  segment: ListShow,
  query: string,
  archive: boolean,
): ListRow<T>[] {
  const cards = (entries: readonly T[]) =>
    entries.map((entry): ListRow<T> => ({
      kind: 'card',
      key: entry.config.uuid,
      entry,
    }));
  const shown = nameMatching(lists[segment], query);
  if (segment !== 'open' || !archive) {
    return cards(shown);
  }
  if (query.trim() !== '') {
    const hits = nameMatching(lists.archive, query);
    return hits.length > 0
      ? [
          ...cards(shown),
          { kind: 'archiveHead', key: 'archive-head', count: hits.length },
          ...cards(hits),
        ]
      : cards(shown);
  }
  const count = lists.archive.length;
  return count > 0
    ? [...cards(shown), { kind: 'archiveRow', key: ARCHIVE_ROW_KEY, count }]
    : cards(shown);
}
