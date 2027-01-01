import {
  waterPrefilled,
  wishAsGrams,
  wishAsRatio,
  wishWithDose,
} from '../target-rules';

describe('the target of a brew', () => {
  it('stays as it is in grams where it is only shown as a ratio, and back', () => {
    const asRatio = wishAsRatio({ grams: 36 }, 19);

    expect(asRatio.grams).toBe(36);
    expect(asRatio.ratio).toBeCloseTo(1.8947, 4);
    expect(wishAsGrams(asRatio)).toEqual({ grams: 36 });
  });

  it('follows the dose where it was entered as a ratio, in tenths of a gram', () => {
    expect(wishWithDose({ grams: 36, ratio: 2 }, 19)).toEqual({
      grams: 38,
      ratio: 2,
    });
    expect(wishWithDose({ grams: 36, ratio: 2.05 }, 18.3).grams).toBe(37.5);
    expect(wishWithDose({ grams: 36 }, 19)).toEqual({ grams: 36 });
  });

  it('stays in grams without a dose, and is never worked out from none', () => {
    const wish = { grams: 36, ratio: 2 };

    for (const dose of [0, undefined, Number.NaN]) {
      expect(wishWithDose(wish, dose)).toEqual(wish);
      expect(wishAsRatio(wish, dose)).toEqual({ grams: 36 });
    }
    expect(wishAsRatio({ grams: 0 }, 18)).toEqual({ grams: 0 });
  });

  it('leaves the water to what is measured', () => {
    expect(waterPrefilled({ target_weight: 250 })).toBeFalse();
    expect(waterPrefilled({ target_weight: 0 })).toBeTrue();
    expect(waterPrefilled({})).toBeTrue();
  });
});
