/**
 * Inherits all roasting types
 */
export enum BREW_QUANTITY_TYPES_ENUM {
  GR = 'gr',
  ML = 'ml',
}

type BrewQuantityTypeKey = keyof typeof BREW_QUANTITY_TYPES_ENUM;

/** The stored value 'gr' stays as it is; the unit shows as the symbol. */
const UNIT_SYMBOLS: Record<BrewQuantityTypeKey, string> = { GR: 'g', ML: 'ml' };

/** The units of a brew quantity as a form offers them: stored key and symbol. */
export const BREW_QUANTITY_UNITS = (
  Object.keys(UNIT_SYMBOLS) as BrewQuantityTypeKey[]
).map((key) => ({ key, symbol: UNIT_SYMBOLS[key] }));

/**
 * The unit symbol of a stored quantity type, '' for an unknown one. Brews
 * store the key ('GR'). Before, the barista mode stored the value ('gr');
 * those brews are read as they are, without rewriting them.
 */
export function brewQuantityTypeName(type: string): string {
  const key = (Object.keys(UNIT_SYMBOLS) as BrewQuantityTypeKey[]).find(
    (name) =>
      name === type || (BREW_QUANTITY_TYPES_ENUM[name] as string) === type,
  );
  return key ? UNIT_SYMBOLS[key] : '';
}

/** The unit a quantity is shown with: an unknown or missing one as grams, the unit a brew starts with. */
export function brewQuantityUnit(type: string): string {
  return brewQuantityTypeName(type) || UNIT_SYMBOLS.GR;
}
