/**
 * How many of `items` have each value, an item once per value, in the order
 * the values are first seen. Blank values are left out; `without` counts the
 * items that have none but blank ones.
 */
export function countValues<T>(
  items: readonly T[],
  valuesOf: (item: T) => readonly (string | null | undefined)[],
): { counts: Map<string, number>; without: number } {
  const counts = new Map<string, number>();
  let without = 0;
  for (const item of items) {
    let counted = false;
    for (const value of new Set(valuesOf(item))) {
      if (value && value.trim() !== '') {
        counts.set(value, (counts.get(value) ?? 0) + 1);
        counted = true;
      }
    }
    if (!counted) {
      without++;
    }
  }
  return { counts, without };
}
