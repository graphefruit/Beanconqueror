/**
 * The entries by their key, both in stored order; those without a key are left
 * out. `Map.groupBy` comes only with iOS 17.4.
 */
export function groupedBy<T>(
  entries: readonly T[],
  keyOf: (entry: T) => string,
): Map<string, T[]> {
  const grouped = new Map<string, T[]>();
  for (const entry of entries) {
    const key = keyOf(entry);
    const known = grouped.get(key);
    if (known) {
      known.push(entry);
    } else if (key) {
      grouped.set(key, [entry]);
    }
  }
  return grouped;
}
