import type { Measured } from '../brew-session';
import type { BrewKind } from './measure-sources';

/** The amounts of a brew that a scale weighs: the water poured in and the beverage that came out. */
export const WEIGHED_AMOUNTS = [
  'water',
  'beverage',
] as const satisfies readonly (keyof Measured)[];
export type WeighedAmount = (typeof WEIGHED_AMOUNTS)[number];

/** What stands on the second cell of a scale, below the dripper. */
export const AMOUNT_ON_SECOND_CELL: WeighedAmount = 'beverage';

/**
 * Which amount the weight of a scale is: the beverage of an espresso, whose cup
 * stands on it, and the water of every other brew, which is poured onto it.
 */
export function weighedAmount({
  espresso,
}: Pick<BrewKind, 'espresso'>): WeighedAmount {
  return espresso ? 'beverage' : 'water';
}
