import { scaleGrams } from '../scale-grams';

describe('scaleGrams', () => {
  it('reads one decimal, and nothing without a scale that answers', () => {
    expect(scaleGrams({ getWeight: () => 18.26 })).toBe(18.3);
    expect(scaleGrams(null)).toBe(0);
    expect(
      scaleGrams({
        getWeight: () => {
          throw new Error('gone');
        },
      }),
    ).toBe(0);
  });
});
