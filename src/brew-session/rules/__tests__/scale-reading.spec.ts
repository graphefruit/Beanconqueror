import { inTenths } from '../scale-reading';

describe('inTenths', () => {
  it('rounds each weight of a reading to tenths of a gram', () => {
    expect(
      inTenths({
        actual: 20.04,
        old: 19.94,
        smoothed: 20.06,
        oldSmoothed: 19.96,
        notMutatedWeight: -20.04,
      }),
    ).toEqual({
      actual: 20,
      old: 19.9,
      smoothed: 20.1,
      oldSmoothed: 20,
      notMutatedWeight: -20,
    });
  });

  it('counts what a machine or a scale leaves out as 0', () => {
    expect(
      inTenths({ actual: 7.25, old: undefined, smoothed: Number.NaN }),
    ).toEqual({
      actual: 7.3,
      old: 0,
      smoothed: 0,
      oldSmoothed: 0,
      notMutatedWeight: 0,
    });
  });
});
