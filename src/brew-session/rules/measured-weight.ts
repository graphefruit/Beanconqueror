import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';

/** The amounts of a brew that a scale weighs: the water poured in and the beverage that came out. */
export const WEIGHED_AMOUNTS = [
  'brew_quantity',
  'brew_beverage_quantity',
] as const;
export type WeighedAmount = (typeof WEIGHED_AMOUNTS)[number];

/**
 * Which amount the weight of a scale is: the beverage of an espresso, whose cup
 * stands on it, and the water of every other brew, which is poured onto it.
 */
export function weighedAmount(style: PREPARATION_STYLE_TYPE): WeighedAmount {
  return style === PREPARATION_STYLE_TYPE.ESPRESSO
    ? 'brew_beverage_quantity'
    : 'brew_quantity';
}

/**
 * Which amount the second cell of a scale weighs: the beverage below the
 * dripper. An espresso has nothing on it.
 */
export function amountOnSecondCell(
  style: PREPARATION_STYLE_TYPE,
): WeighedAmount | undefined {
  return style === PREPARATION_STYLE_TYPE.ESPRESSO
    ? undefined
    : 'brew_beverage_quantity';
}
