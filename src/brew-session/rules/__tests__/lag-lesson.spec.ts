import { lagLesson, stoppedByWeight } from '../lag-lesson';

/** What the app worked out with one weight. */
function frame(
  more: Partial<{
    calc_exceeds_weight: boolean;
    average_flow_rate: number;
    target_weight: number;
    actual_scale_weight: number;
    residual_lag_time: number;
  }> = {},
) {
  return {
    calc_exceeds_weight: false,
    average_flow_rate: 2,
    target_weight: 36,
    actual_scale_weight: 30,
    residual_lag_time: 0.9,
    ...more,
  };
}

describe('stoppedByWeight', () => {
  it('tells a shot the weight stopped from one stopped by hand or ended by its program', () => {
    expect(
      stoppedByWeight({
        brewbyweight: [frame(), frame({ calc_exceeds_weight: true }), frame()],
      }),
    ).toBeTrue();
    expect(stoppedByWeight({ brewbyweight: [frame(), frame()] })).toBeFalse();
  });

  it('says no for a shot without a target, which every weight is enough for', () => {
    for (const target_weight of [0, undefined]) {
      expect(
        stoppedByWeight({
          brewbyweight: [frame({ calc_exceeds_weight: true, target_weight })],
        }),
      )
        .withContext(`${target_weight} g`)
        .toBeFalse();
    }
  });

  it('says no for a shot without a scale or a machine to stop', () => {
    expect(stoppedByWeight({ brewbyweight: [] })).toBeFalse();
    expect(stoppedByWeight({})).toBeFalse();
  });
});

describe('lagLesson', () => {
  it('is none for a shot stopped by hand', () => {
    expect(
      lagLesson({
        brewbyweight: [frame(), frame({ actual_scale_weight: 40 })],
      }),
    ).toBeUndefined();
    expect(lagLesson({ brewbyweight: [] })).toBeUndefined();
    expect(lagLesson({})).toBeUndefined();
  });

  it('is none for a shot without a target', () => {
    expect(
      lagLesson({
        brewbyweight: [
          frame({ calc_exceeds_weight: true, target_weight: 0 }),
          frame({ actual_scale_weight: 40, target_weight: 0 }),
        ],
      }),
    ).toBeUndefined();
  });

  it('is none when the flow at the stop is below 0.1 g/s or missing', () => {
    for (const flow of [0.09, 0, Number.NaN, undefined]) {
      expect(
        lagLesson({
          brewbyweight: [
            frame({ calc_exceeds_weight: true, average_flow_rate: flow }),
            frame({ actual_scale_weight: 40 }),
          ],
        }),
      )
        .withContext(`${flow} g/s`)
        .toBeUndefined();
    }
  });

  it('moves half way to the ideal lag, read from the last frame', () => {
    // Overshoot of 2 g at 2 g/s: ideal 1.9 s, half way 1.4 s.
    expect(
      lagLesson({
        brewbyweight: [
          frame({ calc_exceeds_weight: true, actual_scale_weight: 34 }),
          frame({ actual_scale_weight: 38 }),
        ],
      }),
    ).toEqual({ used: 0.9, lag: 1.4 });
  });

  it('starts from the lag the shot was stopped with', () => {
    expect(
      lagLesson({
        brewbyweight: [
          frame({ calc_exceeds_weight: true, residual_lag_time: 0.4 }),
          frame({ actual_scale_weight: 36, residual_lag_time: 1.5 }),
        ],
      }),
    ).toEqual({ used: 0.4, lag: 0.4 });
  });

  it('reads the cup when it was weighed after the last frame', () => {
    // 1 g short at 2 g/s: ideal 0.4 s, half way 0.65 s.
    expect(
      lagLesson(
        {
          brewbyweight: [
            frame({ calc_exceeds_weight: true }),
            frame({ actual_scale_weight: 50 }),
          ],
        },
        35,
      )?.lag,
    ).toBe(0.65);
  });

  it('stays between 0.1 and 2 s', () => {
    const shot = { brewbyweight: [frame({ calc_exceeds_weight: true })] };
    expect(lagLesson(shot, 0)?.lag).toBe(0.1);
    expect(lagLesson(shot, 100)?.lag).toBe(2);
  });

  it('rounds to steps of 0.05 s', () => {
    const shot = { brewbyweight: [frame({ calc_exceeds_weight: true })] };
    // 0.36 g over at 2 g/s: ideal 1.08 s, half way 0.99 s.
    expect(lagLesson(shot, 36.36)?.lag).toBe(1);
    // 0.14 g over: half way 0.935 s.
    expect(lagLesson(shot, 36.14)?.lag).toBe(0.95);
  });
});
