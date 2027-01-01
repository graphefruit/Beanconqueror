import type { DraftField, DraftValues, FoundValue } from './brew-draft';

/**
 * What somebody wants to get out of a brew, as pure functions: grams of the beverage of an
 * espresso, of the water of any other brew. It was entered in grams, or as a ratio to the dose
 * that it then follows.
 */
export interface BrewWish {
  readonly grams: number;
  /** Grams for each gram of the dose; left out where it was entered in grams. */
  readonly ratio?: number;
}

/**
 * The same with another dose, or with another ratio. Without a dose the grams stay. Not to be
 * asked as long as both are as they were: 36 g of 19 g stay 36 g, whatever 1 : 1.9 would give.
 */
export function wishWithDose(wish: BrewWish, dose: number): BrewWish {
  return wish.ratio && dose > 0
    ? { ...wish, grams: Math.round(wish.ratio * dose * 10) / 10 }
    : wish;
}

/** It follows the dose from now on; its grams stay. */
export function wishAsRatio({ grams }: BrewWish, dose: number): BrewWish {
  return grams > 0 && dose > 0 ? { grams, ratio: grams / dose } : { grams };
}

/** It does not follow the dose any more; its grams stay. */
export function wishAsGrams({ grams }: BrewWish): BrewWish {
  return { grams };
}

/**
 * Whether the water of a brew that has not begun is filled in from an earlier one. Beside a target
 * it is only what is measured, and the one of before would stand there as if it were.
 */
export function waterPrefilled({
  target_weight,
}: Readonly<Partial<DraftValues>>): boolean {
  return !(target_weight > 0);
}

/** What a choice means for a field; without a value found it is emptied. */
export interface Offer {
  readonly field: DraftField;
  readonly found?: FoundValue;
}

/**
 * The same offers, but none for the water, and nothing left in it that was taken over, where the
 * brew has a target after them: beside that the water is only what is measured. `values` are those
 * before the choice.
 */
export function withoutWater(
  offers: readonly Offer[],
  values: Readonly<DraftValues>,
  isEntered: (field: DraftField) => boolean,
): readonly Offer[] {
  const offered = offers.find(({ field }) => field === 'target_weight');
  const isTaken = offered !== undefined && !isEntered('target_weight');
  return waterPrefilled(isTaken ? (offered.found?.values ?? {}) : values)
    ? offers
    : [
        ...offers.filter(({ field }) => field !== 'brew_quantity'),
        { field: 'brew_quantity' },
      ];
}
