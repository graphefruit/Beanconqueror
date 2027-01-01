import { beanSums } from '../bean-sum-rules';

const words = {
  t: (key: string, params?: object) =>
    params ? `${key} ${Object.values(params).join(' ')}` : key,
  language: 'de',
};
const BOTH = ['bean_weight_in', 'grind_weight'] as const;
const part = (grind_weight: number, bean_weight_in?: number) => ({
  bean: 'a',
  grind_weight,
  ...(bean_weight_in !== undefined && { bean_weight_in }),
});

describe('what stands below the beans of a brew', () => {
  const grinding = (...parts: ReturnType<typeof part>[]) =>
    beanSums(parts, BOTH, words).grinding;

  it('is what stays in the grinder, only where each bean has both weights', () => {
    expect(grinding(part(18, 20))).toBe('BREW_HEAD.GRIND_LOSS 2,0\u00a0g');
    expect(grinding(part(10, 11), part(8, 8.5))).toBe(
      'BREW_HEAD.GRIND_LOSS 1,5\u00a0g',
    );
    for (const parts of [
      [part(18)],
      [part(0, 20)],
      [part(10, 11), part(8)],
      // More comes out than went in: that is no loss.
      [part(20, 18)],
      [part(18, 18)],
    ]) {
      expect(grinding(...parts)).toBe('BREW_HEAD.WHEN_WEIGHED');
    }
  });

  it('is nothing for one bean with its dose alone', () => {
    expect(beanSums([part(18)], ['grind_weight'], words)).toEqual({});
  });

  it('is what several add up to, with a dash for nothing', () => {
    const { together } = beanSums([part(10.25), part(8)], BOTH, words);
    expect(together?.map(({ text }) => text)).toEqual(['–', '18,25\u00a0g']);
  });
});
