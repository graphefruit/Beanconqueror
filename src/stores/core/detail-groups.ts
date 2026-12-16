/** A group of a detail page: its values under one heading. */
export interface DetailGroup<G extends string, K> {
  readonly id: G;
  readonly keys: readonly K[];
}

/**
 * The groups of a detail page from a table of groups and their values in
 * the order they are shown: only the values `shown` says to show, and no
 * group left without one.
 */
export function detailGroups<G extends string, K>(
  table: readonly (readonly [G, readonly K[]])[],
  shown: (key: K) => boolean,
): DetailGroup<G, K>[] {
  return table
    .map(([id, keys]) => ({ id, keys: keys.filter(shown) }))
    .filter((group) => group.keys.length > 0);
}
