import { bagsUpTo, splitBean } from '../bean-split-rules';

describe('bean-split-rules', () => {
  describe('splitBean', () => {
    it('keeps the sums of weight, cost and green bean weight', () => {
      const { rest, bags } = splitBean(
        { weight: 300, cost: 10, greenWeight: 355 },
        [100, 100],
      );
      expect(bags).toEqual([
        { weight: 100, cost: 3.33, greenWeight: 118.33 },
        { weight: 100, cost: 3.33, greenWeight: 118.33 },
      ]);
      expect(rest).toEqual({ weight: 100, cost: 3.34, greenWeight: 118.34 });
    });

    it('leaves the cents a rounding leaves over with a rest that weighs nothing', () => {
      const { rest, bags } = splitBean(
        { weight: 300, cost: 10, greenWeight: 0 },
        [100, 100, 100],
      );
      expect(bags.map((bag) => bag.cost)).toEqual([3.33, 3.33, 3.33]);
      expect(rest).toEqual({ weight: 0, cost: 0.01, greenWeight: 0 });
    });

    it('counts a weight that is not a number as 0', () => {
      const { rest, bags } = splitBean(
        { weight: 250, cost: 20, greenWeight: 0 },
        [NaN],
      );
      expect(bags[0]).toEqual({ weight: 0, cost: 0, greenWeight: 0 });
      expect(rest).toEqual({ weight: 0, cost: 20, greenWeight: 0 });
    });

    it('shares the green bean weight in proportion to the weight', () => {
      const { rest, bags } = splitBean(
        { weight: 250, cost: 0, greenWeight: 300 },
        [50],
      );
      expect(bags[0].greenWeight).toBe(60);
      expect(rest.greenWeight).toBe(240);
    });

    it('rounds the weight to one digit', () => {
      const { rest, bags } = splitBean(
        { weight: 250, cost: 0, greenWeight: 0 },
        [33.33],
      );
      expect(bags[0].weight).toBe(33.3);
      expect(rest.weight).toBe(216.7);
    });

    it('takes no more than a weight finer than one digit holds', () => {
      const { rest, bags } = splitBean(
        { weight: 18.25, cost: 5, greenWeight: 21 },
        [9, 9.3],
      );
      expect(bags.map((bag) => bag.weight)).toEqual([9, 9.25]);
      expect(rest).toEqual({ weight: 0, cost: 0, greenWeight: 0 });
    });

    it('gives the last bag what is left to the last trace where the bags use it up', () => {
      const more = splitBean(
        { weight: 18.24, cost: 10, greenWeight: 0 },
        [9, 9.2],
        18.24,
      );
      expect(more.bags.map((bag) => bag.weight)).toEqual([9, 9.24]);
      expect(more.rest).toEqual({ weight: 0, cost: 0, greenWeight: 0 });

      const less = splitBean(
        { weight: 250, cost: 0, greenWeight: 0 },
        [18.3],
        250 - 231.75,
      );
      expect(less.bags[0].weight).toBe(18.25);
      expect(less.rest.weight).toBe(231.75);
    });

    it('shares no more cost and green bean weight than there is', () => {
      const grams = [69.9, 30.8, 14.1, 0.2];
      const { rest, bags } = splitBean(
        { weight: 115, cost: 49.17, greenWeight: 49.17 },
        grams,
      );
      expect(rest).toEqual({ weight: 0, cost: 0, greenWeight: 0 });
      const cents = bags.reduce((sum, bag) => sum + bag.cost * 100, 0);
      expect(Math.round(cents)).toBe(4917);

      const cheap = splitBean(
        { weight: 100, cost: 0.05, greenWeight: 0 },
        Array<number>(10).fill(10),
      );
      expect(cheap.bags.every((bag) => bag.cost >= 0)).toBeTrue();
      expect(cheap.rest.cost).toBe(0);
    });

    it('leaves the rest the hundredths it has', () => {
      const { rest } = splitBean(
        { weight: 250.25, cost: 0, greenWeight: 0 },
        [18.5, 100],
      );
      expect(rest.weight).toBe(131.75);
    });

    it('counts a bean of weight 0 or without a cost as costing nothing', () => {
      expect(
        splitBean({ weight: 0, cost: 12, greenWeight: 0 }, [10]).bags[0].cost,
      ).toBe(0);
      const { rest, bags } = splitBean(
        {
          weight: 100,
          cost: undefined,
          greenWeight: 0,
        },
        [10],
      );
      expect(bags[0].cost).toBe(0);
      expect(rest.cost).toBe(0);
    });

    it('leaves the bean as it is without bags', () => {
      expect(splitBean({ weight: 80, cost: 5, greenWeight: 90 }, [])).toEqual({
        rest: { weight: 80, cost: 5, greenWeight: 90 },
        bags: [],
      });
    });
  });

  describe('bagsUpTo', () => {
    it('adds bags while a whole one still fits', () => {
      expect(bagsUpTo(250, 0, 60)).toEqual({ count: 4, left: 10 });
    });

    it('adds one bag when it takes all that is left', () => {
      expect(bagsUpTo(100, 40, 60)).toEqual({ count: 1, left: 0 });
    });

    it('rounds what is left to one digit', () => {
      expect(bagsUpTo(1, 0, 0.1)).toEqual({ count: 10, left: 0 });
    });

    it('adds nothing for bags without weight', () => {
      expect(bagsUpTo(100, 0, 0)).toEqual({ count: 0, left: 100 });
    });
  });
});
