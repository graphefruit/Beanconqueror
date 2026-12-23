import { nextResidualLag, stoppedByWeight } from '../lag-lesson';

/** What the app worked out with one weight. */
function frame(
  more: Partial<{
    calc_exceeds_weight: boolean;
    average_flow_rate: number;
    target_weight: number;
    actual_scale_weight: number;
  }> = {},
) {
  return {
    calc_exceeds_weight: false,
    average_flow_rate: 2,
    target_weight: 36,
    actual_scale_weight: 30,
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

  it('says no for a shot without a scale or a machine to stop', () => {
    expect(stoppedByWeight({ brewbyweight: [] })).toBeFalse();
    expect(stoppedByWeight({})).toBeFalse();
  });
});

describe('nextResidualLag', () => {
  it('keeps the lag of a shot stopped by hand', () => {
    expect(
      nextResidualLag(
        { brewbyweight: [frame(), frame({ actual_scale_weight: 40 })] },
        0.9,
      ),
    ).toBe(0.9);
    expect(nextResidualLag({ brewbyweight: [] }, 0.9)).toBe(0.9);
  });

  it('keeps the lag when the flow at the stop is below 0.1 g/s or missing', () => {
    for (const flow of [0.09, 0, Number.NaN]) {
      expect(
        nextResidualLag(
          {
            brewbyweight: [
              frame({ calc_exceeds_weight: true, average_flow_rate: flow }),
              frame({ actual_scale_weight: 40 }),
            ],
          },
          0.9,
        ),
      ).toBe(0.9);
    }
  });

  it('moves half way to the ideal lag, read from the last frame', () => {
    // Overshoot of 2 g at 2 g/s: ideal 1.9 s, half way 1.4 s.
    expect(
      nextResidualLag(
        {
          brewbyweight: [
            frame({ calc_exceeds_weight: true, actual_scale_weight: 34 }),
            frame({ actual_scale_weight: 38 }),
          ],
        },
        0.9,
      ),
    ).toBe(1.4);
  });

  it('reads the cup from `finalWeight` when given', () => {
    // 1 g short at 2 g/s: ideal 0.4 s, half way 0.65 s.
    expect(
      nextResidualLag(
        {
          brewbyweight: [
            frame({ calc_exceeds_weight: true }),
            frame({ actual_scale_weight: 50 }),
          ],
        },
        0.9,
        35,
      ),
    ).toBe(0.65);
  });

  it('stays between 0.1 and 2 s', () => {
    const shot = { brewbyweight: [frame({ calc_exceeds_weight: true })] };
    expect(nextResidualLag(shot, 0.9, 0)).toBe(0.1);
    expect(nextResidualLag(shot, 0.9, 100)).toBe(2);
  });

  it('rounds to steps of 0.05 s', () => {
    // 0.36 g over at 2 g/s: ideal 1.08 s, half way 0.99 s.
    expect(
      nextResidualLag(
        { brewbyweight: [frame({ calc_exceeds_weight: true })] },
        0.9,
        36.36,
      ),
    ).toBe(1);
    // 0.14 g over: half way 0.935 s.
    expect(
      nextResidualLag(
        { brewbyweight: [frame({ calc_exceeds_weight: true })] },
        0.9,
        36.14,
      ),
    ).toBe(0.95);
  });
});
