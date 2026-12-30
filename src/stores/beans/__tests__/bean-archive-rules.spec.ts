import {
  archiveAsks,
  askedEmptyAfter,
  askedEmptyOf,
  asksEmpty,
  brewRatingsOfBean,
  emptyBagLeft,
  unarchivedValues,
} from '../bean-archive-rules';
import { beanRatingControl } from '../bean-sheet-rules';

describe('bean archive rules', () => {
  describe('archiveAsks', () => {
    it('asks what the bean form shows', () => {
      expect(archiveAsks({ rating: true, note: false })).toEqual({
        rating: true,
        note: false,
      });
      expect(archiveAsks({ rating: false, note: false })).toEqual({
        rating: false,
        note: false,
      });
    });

    it('asks both with settings stored before the fields could be hidden', () => {
      expect(archiveAsks(undefined)).toEqual({ rating: true, note: true });
      expect(archiveAsks({})).toEqual({ rating: true, note: true });
    });
  });

  describe('brewRatingsOfBean', () => {
    it('reads the ratings of the brews of the bean, one of several beans too', () => {
      const brews = [
        { bean: 'a', rating: 4 },
        { bean: 'a', rating: '3' },
        { bean: 'a' },
        { bean: 'b', rating: 5 },
        { bean: 'b', bean_parts: [{ bean: 'b' }, { bean: 'a' }], rating: 2 },
        null,
        'broken',
      ];

      expect(brewRatingsOfBean(brews, 'a')).toEqual([4, 3, 0, 2]);
      expect(brewRatingsOfBean(brews, 'c')).toEqual([]);
    });

    it('counts a rating that is no number as unrated', () => {
      expect(brewRatingsOfBean([{ bean: 'a', rating: 'x' }], 'a')).toEqual([0]);
    });
  });

  describe('unarchivedValues', () => {
    const before = { rating: 0, note: '' };
    const after = { rating: 4, note: 'Sweet' };

    it('takes rating and note back to before archiving', () => {
      expect(unarchivedValues(after, before, after)).toEqual(before);
    });

    it('keeps a value that was changed since', () => {
      expect(
        unarchivedValues({ rating: 5, note: 'Sweet' }, before, after),
      ).toEqual({ rating: 5, note: '' });
      expect(
        unarchivedValues({ rating: 4, note: 'Edited' }, before, after),
      ).toEqual({ rating: 0, note: 'Edited' });
    });
  });

  describe('beanRatingControl', () => {
    it('takes whole stars on the scale 5', () => {
      expect(beanRatingControl(4, 4, 5, 1)).toEqual({
        value: 4,
        max: 5,
        step: 1,
        stars: true,
      });
    });

    it('steps any other scale, and a stored rating between or above the stars', () => {
      expect(beanRatingControl(8, 0, 10, 0.5).stars).toBeFalse();
      expect(beanRatingControl(3.5, 3.5, 5, 1).stars).toBeFalse();
      expect(beanRatingControl(7, 7, 5, 1)).toEqual({
        value: 7,
        max: 7,
        step: 1,
        stars: false,
      });
    });
  });

  describe('emptyBagLeft', () => {
    it('names the rest from five grams down, never below 0', () => {
      expect(emptyBagLeft(58.5, 53.5)).toBe(5);
      expect(emptyBagLeft(58.6, 53.5)).toBeUndefined();
      expect(emptyBagLeft(250, 254)).toBe(0);
      expect(emptyBagLeft(20, 16.04)).toBe(4);
    });

    it('asks nothing for a bag without weight', () => {
      expect(emptyBagLeft(0, 0)).toBeUndefined();
      expect(emptyBagLeft(Number.NaN, 0)).toBeUndefined();
    });
  });

  describe('the beans asked about an empty bag', () => {
    it('reads a stored list and nothing else', () => {
      expect(askedEmptyOf({ a: 250, b: '250', c: null })).toEqual({ a: 250 });
      expect(askedEmptyOf(null)).toEqual({});
      expect(askedEmptyOf(['a'])).toEqual({});
      expect(askedEmptyOf('a')).toEqual({});
    });

    it('asks again only once the weight of the bag changed', () => {
      expect(asksEmpty({}, 'a', 250)).toBeTrue();
      expect(asksEmpty({ a: 250 }, 'a', 250)).toBeFalse();
      expect(asksEmpty({ a: 250 }, 'a', 500)).toBeTrue();
    });

    it('remembers the bean at its weight, forgets it once archived and drops beans out of stock', () => {
      const inStock = (uuid: string) => uuid !== 'gone';
      expect(askedEmptyAfter({ b: 100, gone: 50 }, 'a', 250, inStock)).toEqual({
        b: 100,
        a: 250,
      });
      expect(
        askedEmptyAfter({ a: 250, b: 100 }, 'a', undefined, inStock),
      ).toEqual({ b: 100 });
    });
  });
});
