import { LAG_BAND_G, lagShots, lagState } from '../lag-rules';
import { storedBrew } from './preparation-fixtures';

describe('lagState', () => {
  it('is still learning below three shots', () => {
    expect(lagState([0.1, -0.2], false).state).toBe('learning');
  });

  it(`has settled when the last five shots are within ±${LAG_BAND_G} g`, () => {
    expect(lagState([2, -1.5, 0.5, -0.5, 0.2, 0, 0.1], false)).toEqual({
      state: 'settled',
      shots: 7,
      within: 5,
      mean: 0.1,
    });
  });

  it('is unstable when the last ten shots spread more than 1 g', () => {
    expect(lagState([0.2, -0.3, 0.9, 0.1, -0.2], false).state).toBe('unstable');
  });

  it('is still learning when it neither settled nor spreads', () => {
    expect(lagState([0.6, 0.7, 0.6, 0.6], false).state).toBe('learning');
  });

  it('only looks at the last ten shots', () => {
    const old = [5, -5, 5, -5];
    const recent = [0.6, 0.8, 0.6, 0.8, 0.6, 0.8, 0.6, 0.8, 0.6, 0.8];

    expect(lagState([...old, ...recent], false)).toEqual({
      state: 'learning',
      shots: 14,
      within: 0,
      mean: 0.7,
    });
  });

  it('is fixed when the user set the lag, whatever the shots say', () => {
    expect(lagState([3, -3, 3], true).state).toBe('fixed');
  });

  it('ignores what is no number', () => {
    expect(lagState([Number.NaN, 0.1, Infinity, 0], false).shots).toBe(2);
  });
});

describe('lagShots', () => {
  const brews = [
    storedBrew('b3', 300, {
      desired_beverage_quantity: 36,
      brew_beverage_quantity: 36.4,
      pressure_profile: 'P1',
    }),
    storedBrew('b1', 100, {
      desired_beverage_quantity: 36,
      brew_beverage_quantity: 35.5,
      pressure_profile: 'P1',
    }),
    storedBrew('b2', 200, {
      desired_beverage_quantity: 40,
      brew_beverage_quantity: 41,
      pressure_profile: 'P2',
    }),
    storedBrew('b4', 400, {
      desired_beverage_quantity: 0,
      brew_beverage_quantity: 36,
    }),
    storedBrew('b5', 500, {
      desired_beverage_quantity: 36,
      brew_beverage_quantity: 0,
    }),
    storedBrew('b6', 600, {
      method_of_preparation: 'other',
      desired_beverage_quantity: 36,
      brew_beverage_quantity: 37,
    }),
    'damaged',
  ];

  it('reads how far each shot of the method missed its target, oldest first', () => {
    expect(lagShots(brews, 'p1')).toEqual([-0.5, 1, 0.4]);
  });

  it('reads the shots of one program only', () => {
    expect(lagShots(brews, 'p1', 'P1')).toEqual([-0.5, 0.4]);
  });
});
