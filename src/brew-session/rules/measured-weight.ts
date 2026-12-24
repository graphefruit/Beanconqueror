import type { Measured } from '../brew-session';
import type { BrewKind } from './measure-sources';

/** The amounts of a brew that a scale weighs: the water poured in and the beverage that came out. */
export const WEIGHED_AMOUNTS = [
  'brew_quantity',
  'brew_beverage_quantity',
] as const;
export type WeighedAmount = (typeof WEIGHED_AMOUNTS)[number];

/** What a session calls them, which knows no brew. */
export const MEASURED_AS = {
  brew_quantity: 'water',
  brew_beverage_quantity: 'beverage',
} as const satisfies Record<WeighedAmount, keyof Measured>;

/** What stands on the second cell of a scale, below the dripper. */
export const AMOUNT_ON_SECOND_CELL: WeighedAmount = 'brew_beverage_quantity';

/**
 * Which amount the weight of a scale is: the beverage of an espresso, whose cup
 * stands on it, and the water of every other brew, which is poured onto it.
 */
export function weighedAmount({
  espresso,
}: Pick<BrewKind, 'espresso'>): WeighedAmount {
  return espresso ? 'brew_beverage_quantity' : 'brew_quantity';
}
