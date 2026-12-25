import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import type { IBrew } from '../../interfaces/brew/iBrew';

/** What is worked out of the amounts of a brew, as pure functions. Nothing is rounded here. */

export type BrewAmounts = Readonly<
  Pick<
    IBrew,
    'grind_weight' | 'brew_quantity' | 'brew_beverage_quantity' | 'tds'
  >
>;

/**
 * Percent of the dose that is in the cup. No number above 0 as long as an amount is missing:
 * without a dose it is infinite, or none.
 */
export function extractionYield(
  { grind_weight, brew_quantity, brew_beverage_quantity, tds }: BrewAmounts,
  style: PREPARATION_STYLE_TYPE | undefined,
): number {
  // All the water of an immersion takes up as much, also what stays in the grounds.
  const isImmersion =
    style === PREPARATION_STYLE_TYPE.FULL_IMMERSION && brew_quantity > 0;
  const liquid = isImmersion ? brew_quantity : brew_beverage_quantity;
  return (liquid * tds) / grind_weight;
}

/** Of the dose, in the water or in what comes out of an espresso; undefined without both. */
export function gramsPerLiter(
  { grind_weight, brew_quantity, brew_beverage_quantity }: BrewAmounts,
  style: PREPARATION_STYLE_TYPE | undefined,
): number | undefined {
  const liquid =
    style === PREPARATION_STYLE_TYPE.ESPRESSO
      ? brew_beverage_quantity
      : brew_quantity;
  return liquid > 0 && grind_weight > 0
    ? (grind_weight * 1000) / liquid
    : undefined;
}

/**
 * Percent of coffee that is dissolved, from the degrees that a refractometer for sugar shows. Its
 * line lies a little below 0 at the start.
 */
export function tdsOfBrix(brix: number): number {
  return Math.max(0, (0.0036 * brix + 0.7897) * brix - 0.0071);
}
