/**
 * The limit of the values standard shows of its own, shared by the brew and
 * the bean card: a user chooses them himself, at most six beside those of
 * compact. Stored choices with more are kept as they are; they lock further
 * fields until one goes off.
 */
export const CARD_FIELD_MAX = 6;

/** A switch "Show on the card". */
export interface CardSwitch {
  readonly on: boolean;
  /** Off on a full card: shown with the reason, not changed. */
  readonly locked: boolean;
}

/** How many of `keys` are switched on in `set`; a missing key is off. */
export function cardFieldCount(set: object, keys: readonly string[]): number {
  const values = set as Readonly<Record<string, unknown>>;
  return keys.filter((key) => values[key] === true).length;
}

/**
 * The switch of a field on a card with `count` fields on: a field on can
 * always go off, a field off only goes on while the card has room.
 */
export function cardSwitch(on: boolean, count: number): CardSwitch {
  return { on, locked: !on && count >= CARD_FIELD_MAX };
}
