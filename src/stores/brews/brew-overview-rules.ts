import { field } from '../core/stored-entry-fields';

/** Rules of the overview on the Home tab, as pure functions of store data. */

/** A brew in its stored form; older brews may lack fields. */
export type StoredBrew = Readonly<Record<string, unknown>>;

/** The `config.unix_timestamp` of a stored brew, 0 when it has none. */
export function brewTime(brew: StoredBrew): number {
  const config = field(brew, 'config', { unix_timestamp: 0 }) as {
    unix_timestamp?: unknown;
  } | null;
  return (config?.unix_timestamp ?? 0) as number;
}

/**
 * The `limit` newest brews that `keep` accepts, newest first; of brews with
 * the same time the one stored first comes first, as after a stable sort.
 * One pass, without sorting all brews.
 */
export function recentBrews<B extends StoredBrew>(
  brews: readonly B[],
  keep: (brew: B) => boolean,
  limit = 10,
): B[] {
  const newest: { brew: B; at: number }[] = [];
  if (limit <= 0) {
    return [];
  }
  for (const brew of brews) {
    const at = brewTime(brew);
    if (
      (newest.length === limit && !(at > newest[limit - 1].at)) ||
      !keep(brew)
    ) {
      continue;
    }
    let index = newest.length;
    while (index > 0 && newest[index - 1].at < at) {
      index--;
    }
    newest.splice(index, 0, { brew, at });
    if (newest.length > limit) {
      newest.pop();
    }
  }
  return newest.map((entry) => entry.brew);
}

/** Whether one of the entries is current, as for the hints on the tab bar. */
export function hasActive(
  entries: readonly { readonly finished: boolean }[],
): boolean {
  return entries.some((entry) => entry.finished === false);
}
