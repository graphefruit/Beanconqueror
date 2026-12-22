/**
 * The fields of a stored entry as a model reads them. Older versions and
 * imports stored some fields as undefined, and text fields also as null or
 * as a number: undefined and null keep the default of `model`, a number in a
 * text field is read as text. A missing entry, such as a deleted grinder of a
 * brew, keeps all defaults. Only read so, nothing is written.
 */
export function storedFields(
  model: object,
  stored: object | undefined,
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

/**
 * A stored number as a number. Older data and imports keep some numbers as
 * text, also with a decimal comma ('250', '12,50'); a value that is missing,
 * empty or no number is 0.
 */
export function storedNumber(value: unknown): number {
  const number =
    typeof value === 'string' && value.trim() !== ''
      ? Number(value.trim().replace(',', '.'))
      : value;
  return typeof number === 'number' && Number.isFinite(number) ? number : 0;
}
