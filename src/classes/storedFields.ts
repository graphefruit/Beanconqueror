/**
 * The fields of a stored entry as a model reads them. Older versions and
 * imports stored some fields as undefined, text and list fields also as null
 * and texts as a number: undefined and null keep the default of `model`, a
 * number in a text field is read as text. A missing entry, such as a deleted grinder of a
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
    if (
      value === undefined ||
      (value === null && (text || Array.isArray(defaults[key])))
    ) {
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

/** The texts of a stored list of texts; none when it is no list. */
export function storedTexts(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry) => typeof entry === 'string')
    : [];
}

/**
 * What says yes and no: a cell of Excel, and what is typed as text in English
 * and German, in lower case. A cross ticks a column by hand. An empty cell is
 * no.
 */
const YES_NO = new Map<unknown, boolean>([
  [true, true],
  [1, true],
  ['true', true],
  ['yes', true],
  ['wahr', true],
  ['ja', true],
  ['1', true],
  ['x', true],
  [false, false],
  [0, false],
  [undefined, false],
  [null, false],
  ['', false],
  ['false', false],
  ['no', false],
  ['falsch', false],
  ['nein', false],
  ['0', false],
]);

/**
 * A yes or no of an Excel cell or a stored entry; the Excel import once stored
 * its cells as they were ("no", 1). Undefined for a value that is neither.
 */
export function storedYesNo(value: unknown): boolean | undefined {
  return YES_NO.get(
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  );
}
