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
