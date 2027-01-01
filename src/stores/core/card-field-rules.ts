/**
 * The limit of the values standard shows of its own, shared by the brew and
 * the bean card: a user chooses them himself, at most six beside those of
 * compact. Stored choices with more are kept as they are.
 */
export const CARD_FIELD_MAX = 6;

/** How many of `keys` are switched on in `set`; a missing key is off. */
export function cardFieldCount(set: object, keys: readonly string[]): number {
  const values = set as Readonly<Record<string, unknown>>;
  return keys.filter((key) => values[key] === true).length;
}
