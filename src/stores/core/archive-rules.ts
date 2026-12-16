import { ListSegment } from './archive-list';

/** Rules shared by the equipment lists with an archive, as pure functions. */

interface Named {
  readonly name?: string;
}

/** Orders entries by name in the order of the language; no name is ''. */
export function nameOrder(a: Named, b: Named): number {
  return (a.name ?? '').localeCompare(b.name ?? '');
}

/** A copy of the entries by name in the order of the language. */
export function byName<T extends Named>(entries: readonly T[]): T[] {
  return [...entries].sort(nameOrder);
}

/**
 * Whether a grinder, vessel or roasting machine is archived. Only a real
 * `true` counts: a damaged flag from an old backup ("true" as text, 1) keeps
 * the entry current, so it never disappears from lists, choices or menus.
 */
export function isArchived(entry: { readonly finished?: unknown }): boolean {
  return entry.finished === true;
}

/**
 * The current and the archived entries, each by name in the order of the
 * language. `isArchived` decides for every entry, so each list keeps the
 * rule it has always had for a damaged `finished`.
 */
export function archiveLists<T extends Named>(
  entries: readonly T[],
  isArchived: (entry: T) => boolean,
): Record<ListSegment, T[]> {
  const sorted = byName(entries);
  return {
    open: sorted.filter((entry) => !isArchived(entry)),
    archive: sorted.filter((entry) => isArchived(entry)),
  };
}

/**
 * Whether entries can be merged: two current ones are there, leaving out
 * those hidden while Undo of their deletion is offered.
 */
export function canMerge<
  T extends { readonly config: { readonly uuid: string } },
>(
  entries: readonly T[],
  hidden: ReadonlySet<string>,
  lists: (entries: readonly T[]) => Record<ListSegment, T[]>,
): boolean {
  return (
    lists(entries.filter((entry) => !hidden.has(entry.config.uuid))).open
      .length >= 2
  );
}
