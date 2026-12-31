import { plausiblePressure } from '../sensor-reading';

describe('plausiblePressure', () => {
  it('takes a pressure as it is reported', () => {
    for (const actual of [9.04, 15, 0, -0.2]) {
      expect(plausiblePressure({ actual, old: 8.9 })).toEqual({
        actual,
        old: 8.9,
      });
    }
  });

  it('takes a pressure that no machine reaches as none', () => {
    for (const actual of [15.01, 451]) {
      expect(plausiblePressure({ actual, old: 9 })).toEqual({
        actual: 0,
        old: 9,
      });
    }
  });

  it('keeps the value before as it was reported, whatever it is', () => {
    expect(plausiblePressure({ actual: 9, old: 451 })).toEqual({
      actual: 9,
      old: 451,
    });
  });

  it('leaves the reading of the sensor alone', () => {
    const reported = { actual: 451, old: 9 };
    plausiblePressure(reported);
    expect(reported).toEqual({ actual: 451, old: 9 });
  });
});
