import {
  LAG_BAND_G,
  lagDiffers,
  lagShotsOf,
  lagState,
  missesOf,
  targetMiss,
} from '../lag-rules';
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
      recent: 5,
      recentWithin: 5,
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
      recent: 5,
      recentWithin: 0,
    });
  });

  it('counts the hits among the last five shots, or as many as there are', () => {
    const five = lagState([0.1, 0.9, -0.1, 0.6, 0.3, -0.7], false);
    expect([five.recent, five.recentWithin]).toEqual([5, 2]);

    const two = lagState([0.1, 0.8], false);
    expect([two.recent, two.recentWithin]).toEqual([2, 1]);
  });

  it('is fixed when the user set the lag, whatever the shots say', () => {
    expect(lagState([3, -3, 3], true).state).toBe('fixed');
  });

  it('ignores what is no number', () => {
    expect(lagState([Number.NaN, 0.1, Infinity, 0], false).shots).toBe(2);
  });
});

describe('targetMiss', () => {
  it('is how far a shot weighs more than its target, or less', () => {
    expect([targetMiss(36, 36.4), targetMiss(36, 35.9)]).toEqual([0.4, -0.1]);
  });

  it('is nothing without a target or a weight', () => {
    expect([targetMiss(0, 36.4), targetMiss(36, 0)]).toEqual([
      undefined,
      undefined,
    ]);
  });
});

describe('what the shots tell about a lag', () => {
  const shots = [
    storedBrew('b3', 300, {
      desired_beverage_quantity: 36,
      brew_beverage_quantity: 36.4,
      pressure_profile: 'P1',
      stopped_by_weight: true,
    }),
    storedBrew('b1', 100, {
      desired_beverage_quantity: 36,
      brew_beverage_quantity: 35.5,
      pressure_profile: 'P1',
      stopped_by_weight: true,
    }),
    storedBrew('b2', 200, {
      desired_beverage_quantity: 40,
      brew_beverage_quantity: 41,
      pressure_profile: 'P2',
      stopped_by_weight: true,
    }),
    // Stopped by hand, or the program ended before the target.
    storedBrew('b7', 250, {
      desired_beverage_quantity: 36,
      brew_beverage_quantity: 22,
      pressure_profile: 'P1',
      stopped_by_weight: false,
    }),
    // Older shots do not say how they ended.
    storedBrew('b8', 260, {
      desired_beverage_quantity: 36,
      brew_beverage_quantity: 36.1,
      pressure_profile: 'P1',
    }),
    storedBrew('b4', 400, {
      desired_beverage_quantity: 0,
      brew_beverage_quantity: 36,
      pressure_profile: 'P1',
      stopped_by_weight: true,
    }),
    storedBrew('b5', 500, {
      desired_beverage_quantity: 36,
      brew_beverage_quantity: 0,
      pressure_profile: 'P1',
      stopped_by_weight: true,
    }),
    storedBrew('b6', 600, {
      method_of_preparation: 'other',
      desired_beverage_quantity: 36,
      brew_beverage_quantity: 37,
      pressure_profile: 'P1',
      stopped_by_weight: true,
    }),
    // A weight stored as text.
    storedBrew('b9', 700, {
      desired_beverage_quantity: 36,
      brew_beverage_quantity: '38',
      pressure_profile: 'P1',
      stopped_by_weight: true,
    }),
    // One that lost its time counts as the oldest.
    storedBrew('b10', 0, {
      config: null,
      desired_beverage_quantity: 36,
      brew_beverage_quantity: 36.2,
      pressure_profile: 'P3',
      stopped_by_weight: true,
    }),
    'damaged',
    null,
  ];

  it('reads how far each shot of a program the weight stopped missed its target, oldest first', () => {
    const told = lagShotsOf(shots, 'p1');
    expect(missesOf(told, 'P1')).toEqual([-0.5, 0.4]);
    expect(missesOf(told, 'P2')).toEqual([1]);
    expect(missesOf(told, 'P3')).toEqual([0.2]);
  });

  it('reads only the shots since the lag was last set', () => {
    const told = lagShotsOf(shots, 'p1');
    expect(missesOf(told, 'P1', 300)).toEqual([0.4]);
    expect(missesOf(told, 'P1', 301)).toEqual([]);
  });
});

describe('lagDiffers', () => {
  it('tells a lag apart from its start value as the page shows both', () => {
    expect(lagDiffers(0.65, 0.5)).toBeTrue();
    expect(lagDiffers(0, 0.5)).toBeTrue();
  });

  it('takes values that read the same to two decimals as equal', () => {
    expect(lagDiffers(0.9, 0.9)).toBeFalse();
    expect(lagDiffers(0.1 + 0.8, 0.9)).toBeFalse();
    expect(lagDiffers(0.901, 0.9)).toBeFalse();
  });
});
