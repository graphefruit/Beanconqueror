import {
  field,
  isStoredObject,
  sharedUuids,
  uuidOf,
} from '../core/stored-entry-fields';

/** The lists of uuids a brew keeps of what it was made with. */
export type BrewListKey = 'method_of_preparation_tools' | 'accessories';

/** The stored brews whose list `key` names `uuid`. */
export function brewsListing(
  storedBrews: readonly unknown[],
  key: BrewListKey,
  uuid: string,
): Record<string, unknown>[] {
  return storedBrews.filter(isStoredObject).filter((brew) => {
    const listed = field(brew, key, []);
    return Array.isArray(listed) && listed.includes(uuid);
  });
}

/**
 * Those of `storedBrews` whose list `key` names `uuid`, as stored but without
 * it; nothing else of them changes. No `Brew` is built: that fills in missing
 * fields and turns numbers kept as text into numbers. A brew is replaced by
 * its uuid, so one that shares its uuid with another of `all` stays as it is:
 * a copy of one would overwrite the other.
 */
export function brewsWithoutListed(
  storedBrews: readonly unknown[],
  key: BrewListKey,
  uuid: string,
  all: readonly unknown[] = storedBrews,
): Record<string, unknown>[] {
  const listing = brewsListing(storedBrews, key, uuid);
  if (listing.length === 0) {
    return [];
  }
  const shared = sharedUuids(all);
  return listing
    .filter((brew) => {
      const own = uuidOf(brew);
      return typeof own === 'string' && own !== '' && !shared.has(own);
    })
    .map((brew) => ({
      ...brew,
      [key]: (brew[key] as unknown[]).filter((listed) => listed !== uuid),
    }));
}
