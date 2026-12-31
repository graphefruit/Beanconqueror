import { storedNumber } from '../../classes/storedFields';

/**
 * Whether a stored entry is an object. A damaged entry that is none, such as
 * null from a broken backup, belongs to nothing and is skipped.
 */
export function isStoredObject(
  entry: unknown,
): entry is Record<string, unknown> {
  return entry !== null && typeof entry === 'object';
}

/** A field of a stored entry, or `missing` when the entry does not have it. */
export function field(
  entry: Record<string, unknown>,
  key: string,
  missing: unknown,
): unknown {
  return Object.hasOwn(entry, key) ? entry[key] : missing;
}

/**
 * A number field of a stored entry as a number. Older data and imports keep
 * some numbers as text, also with a decimal comma ('16', '15,5'); added up
 * as they are, they would join as texts. A field that is missing, empty or
 * no number counts as 0.
 */
export function numberField(
  entry: Record<string, unknown>,
  key: string,
): number {
  return storedNumber(field(entry, key, 0));
}

/**
 * A text field of a stored entry as text. Older data and imports keep some
 * texts as a number (a grind size 15) or null; text methods throw on those.
 * A number becomes its text; anything else that is no text is empty.
 */
export function textField(entry: Record<string, unknown>, key: string): string {
  return asText(field(entry, key, ''));
}

/** A stored value as text, as `textField` reads a field. */
export function asText(value: unknown): string {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return typeof value === 'string' ? value : '';
}

/** The uuid of a stored entry; undefined for a damaged one without. */
export function uuidOf(entry: unknown): unknown {
  return (entry as { config?: { uuid?: unknown } | null } | null)?.config?.uuid;
}

/** The uuids that more than one of the entries has. */
export function sharedUuids(entries: readonly unknown[]): Set<unknown> {
  const seen = new Set<unknown>();
  const shared = new Set<unknown>();
  for (const entry of entries) {
    const uuid = uuidOf(entry);
    if (seen.has(uuid)) {
      shared.add(uuid);
    }
    seen.add(uuid);
  }
  return shared;
}
