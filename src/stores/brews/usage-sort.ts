import { EquipmentUsage, lastUseOf } from './brew-usage.store';

/** The sorts every list of equipment offers (V4 C6). */
export type UsageSort = 'lastUsed' | 'name' | 'brews';

interface Named {
  readonly name: string;
  readonly config: { readonly uuid: string };
}

/**
 * How `sort` orders two entries: by name A to Z, by their brews most first,
 * or used last first, where an unused entry counts as used before any
 * other; equal ones by name.
 */
export function usageComparator<P extends Named>(
  sort: UsageSort,
  usage: ReadonlyMap<string, EquipmentUsage>,
): (a: P, b: P) => number {
  // Stored data may lack a name.
  const byName = (a: P, b: P) => (a.name ?? '').localeCompare(b.name ?? '');
  const number = (key: (item: P) => number) => (a: P, b: P) =>
    key(b) - key(a) || byName(a, b);
  switch (sort) {
    case 'name':
      return byName;
    case 'brews':
      return number((item) => usage.get(item.config.uuid)?.brews ?? 0);
    default:
      return number(
        (item) => lastUseOf(usage.get(item.config.uuid)) ?? -Infinity,
      );
  }
}

/** A sorted copy of `entries`; `reversed` turns the order of the sort. */
export function sortedByUse<P extends Named>(
  entries: readonly P[],
  usage: ReadonlyMap<string, EquipmentUsage>,
  sort: UsageSort,
  reversed: boolean,
): P[] {
  const compare = usageComparator<P>(sort, usage);
  return [...entries].sort((a, b) =>
    reversed ? compare(b, a) : compare(a, b),
  );
}
