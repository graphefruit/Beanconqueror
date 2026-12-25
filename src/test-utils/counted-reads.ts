/**
 * A list that counts how often an entry is taken out of it, for a test on how
 * often a rule walks through it. It counts entries and not walks: filter(),
 * map() and a loop by index ask a list for no iterator that could be counted.
 */
export function countedReads<T>(entries: T[]): {
  readonly list: T[];
  /** Entries taken so far. */
  readonly reads: () => number;
} {
  let reads = 0;
  const list = new Proxy(entries, {
    get(target, key) {
      if (typeof key === 'string' && /^\d+$/.test(key)) {
        reads++;
      }
      return Reflect.get(target, key) as unknown;
    },
  });
  return { list, reads: () => reads };
}
