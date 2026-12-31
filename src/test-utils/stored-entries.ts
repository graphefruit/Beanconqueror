/** The uuid of the brew that is stored to be opened again. */
export const STORED_BREW = 'stored brew';

/** An entry as it is stored under this uuid. */
export function withUuid<T extends { config: { uuid: string } }>(
  entry: T,
  uuid: string,
  fields: Partial<T> = {},
): T {
  Object.assign(entry, fields);
  entry.config.uuid = uuid;
  return entry;
}

/** An entry named like its uuid; the lists of beans and grinders sort by name. */
export function named<T extends { name: string; config: { uuid: string } }>(
  entry: T,
  uuid: string,
  fields: Partial<T> = {},
): T {
  entry.name = uuid;
  return withUuid(entry, uuid, fields);
}

/** Turns every switch of a group on or off, such as the fields of the form. */
export function switchAll(switches: object, on: boolean): void {
  for (const [key, value] of Object.entries(switches)) {
    if (typeof value === 'boolean') {
      (switches as Record<string, boolean>)[key] = on;
    }
  }
}
