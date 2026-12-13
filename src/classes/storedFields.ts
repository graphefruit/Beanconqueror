/**
 * The fields of a stored entry as a model reads them. Older versions and
 * imports stored some fields as undefined, and text fields also as null or
 * as a number: undefined and null keep the default of `model`, a number in a
 * text field is read as text. Only read so, nothing is written. A missing
 * entry, as for a deleted grinder or water, gives no fields.
 */
export function storedFields(
  model: object,
  stored: object | null | undefined,
): Record<string, unknown> {
  const defaults = model as Record<string, unknown>;
  const fields: Record<string, unknown> = {};
  // A plain loop: every stored brew passes here, up to 30,000 at once.
  for (const [key, value] of Object.entries(stored ?? {})) {
    const text = typeof defaults[key] === 'string';
    if (value === undefined || (text && value === null)) {
      continue;
    }
    fields[key] = text && typeof value === 'number' ? String(value) : value;
  }
  return fields;
}
