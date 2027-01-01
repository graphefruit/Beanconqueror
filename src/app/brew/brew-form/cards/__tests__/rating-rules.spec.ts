import {
  fitsStars,
  middleOf,
  NONE_GIVEN,
  pointsOf,
  ratingGiven,
} from '../rating-rules';

const STARS = { max: 5, step: 1 };
const HALVES = { max: 5, step: 0.5 };
const TEN = { max: 10, step: 1 };

describe('a rating on the scale of the settings', () => {
  it('is given in stars where these are five, whole or half', () => {
    expect(fitsStars(undefined, STARS)).toBeTrue();
    expect(fitsStars(undefined, HALVES)).toBeTrue();
    expect(fitsStars(undefined, { max: 5, step: 0.1 })).toBeFalse();
    expect(fitsStars(undefined, TEN)).toBeFalse();
  });

  it('is in stars only where they can show it as it is', () => {
    for (const [rating, scale, fits] of [
      [4, STARS, true],
      [NONE_GIVEN, STARS, true],
      [4.5, STARS, false],
      [4.5, HALVES, true],
      [4.3, HALVES, false],
      // From a scale that was lowered since.
      [8, STARS, false],
    ] as const) {
      expect(fitsStars(rating, scale))
        .withContext(`${rating} of ${scale.max} by ${scale.step}`)
        .toBe(fits);
    }
  });

  it('goes up to the top of the scale, or stays above it as it is', () => {
    expect(pointsOf(7, TEN)).toEqual({ value: 7, max: 10, isGiven: true });
    expect(pointsOf(8, STARS)).toEqual({ value: 8, max: 8, isGiven: true });
  });

  it('is not given yet or left out, which are the same to the keys', () => {
    for (const rating of [undefined, NONE_GIVEN]) {
      expect(pointsOf(rating, TEN)).toEqual({
        value: 0,
        max: 10,
        isGiven: false,
      });
    }
  });

  it('begins in the middle, on a step of the scale', () => {
    expect([100, 10, 7, 5].map((max) => middleOf({ max, step: 1 }))).toEqual([
      50, 5, 4, 3,
    ]);
    expect(middleOf({ max: 5, step: 0.25 })).toBe(2.5);
    expect(middleOf({ max: 0.7, step: 0.1 })).toBe(0.4);
    expect(middleOf({ max: 1, step: 1 })).toBe(1);
  });

  it('is left out on purpose with 0 or nothing, which is another thing than never asked', () => {
    expect(ratingGiven(0, 'de')).toBe('-1');
    expect(ratingGiven(null, 'de')).toBe('-1');
    expect(ratingGiven(4.5, 'de')).toBe('4,5');
    expect(ratingGiven(87, 'en')).toBe('87');
  });
});
