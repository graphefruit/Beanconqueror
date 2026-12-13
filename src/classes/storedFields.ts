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
  return Object.fromEntries(
    Object.entries(stored ?? {}).flatMap(
      ([key, value]): [string, unknown][] => {
        const text = typeof defaults[key] === 'string';
        if (value === undefined || (text && value === null)) {
          return [];
        }
        return [
          [key, text && typeof value === 'number' ? String(value) : value],
        ];
      },
    ),
  );
}
