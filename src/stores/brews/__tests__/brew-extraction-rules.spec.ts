import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import {
  BrewAmounts,
  extractionYield,
  gramsPerLiter,
  tdsOfBrix,
} from '../brew-extraction-rules';

const { ESPRESSO, FULL_IMMERSION, PERCOLATION, POUR_OVER } =
  PREPARATION_STYLE_TYPE;

function brew(amounts: Partial<BrewAmounts>): BrewAmounts {
  return {
    grind_weight: 0,
    brew_quantity: 0,
    brew_beverage_quantity: 0,
    tds: 0,
    ...amounts,
  };
}

/** What went in and what came out, of a brew that has all of it. */
const WHOLE = brew({
  grind_weight: 15,
  brew_quantity: 250,
  brew_beverage_quantity: 210,
  tds: 1.4,
});

describe('extractionYield', () => {
  it('is how much of the dose is in the cup, in percent and not rounded', () => {
    const espresso = brew({
      grind_weight: 18,
      brew_beverage_quantity: 36.4,
      tds: 9.1,
    });

    expect(extractionYield(espresso, ESPRESSO)).toBeCloseTo(18.402222, 6);
  });

  it('goes by what came out, also where the water is known', () => {
    for (const style of [ESPRESSO, POUR_OVER, PERCOLATION, undefined]) {
      expect(extractionYield(WHOLE, style)).withContext(style).toBe(19.6);
    }
  });

  it('goes by the water of an immersion, as far as that is known', () => {
    expect(extractionYield(WHOLE, FULL_IMMERSION)).toBeCloseTo(23.333333, 6);
    expect(
      extractionYield({ ...WHOLE, brew_quantity: 0 }, FULL_IMMERSION),
    ).toBe(19.6);
  });

  it('is no number above 0 as long as something of it is missing', () => {
    for (const missing of ['grind_weight', 'brew_beverage_quantity', 'tds']) {
      const yielded = extractionYield({ ...WHOLE, [missing]: 0 }, POUR_OVER);

      expect(Number.isFinite(yielded) && yielded > 0)
        .withContext(missing)
        .toBeFalse();
    }
  });
});

describe('gramsPerLiter', () => {
  it('sets the dose against the water', () => {
    for (const style of [POUR_OVER, FULL_IMMERSION, PERCOLATION, undefined]) {
      expect(gramsPerLiter(WHOLE, style)).withContext(style).toBe(60);
    }
  });

  it('sets the dose of an espresso against what came out', () => {
    expect(
      gramsPerLiter(
        brew({
          grind_weight: 18,
          brew_quantity: 300,
          brew_beverage_quantity: 36,
        }),
        ESPRESSO,
      ),
    ).toBe(500);
  });

  it('is not there without a dose or an amount', () => {
    expect(gramsPerLiter({ ...WHOLE, grind_weight: 0 }, POUR_OVER))
      .withContext('dose')
      .toBeUndefined();
    expect(gramsPerLiter({ ...WHOLE, brew_quantity: 0 }, POUR_OVER))
      .withContext('water')
      .toBeUndefined();
    expect(gramsPerLiter({ ...WHOLE, brew_beverage_quantity: 0 }, ESPRESSO))
      .withContext('beverage')
      .toBeUndefined();
  });
});

describe('tdsOfBrix', () => {
  it('is what is dissolved in coffee that a refractometer for sugar shows so many degrees of', () => {
    expect(tdsOfBrix(1.8)).toBeCloseTo(1.426024, 6);
    expect(tdsOfBrix(10)).toBeCloseTo(8.2499, 6);
  });

  it('is never below nothing', () => {
    expect(tdsOfBrix(0)).toBe(0);
    expect(tdsOfBrix(0.005)).toBe(0);
  });
});
