import { ToFixedPipe } from '../toFixed';

describe('ToFixedPipe', () => {
  const pipe = new ToFixedPipe();

  it('rounds to the given number of decimals', () => {
    expect(pipe.transform(1.2345, 1)).toBe(1.2);
    expect(pipe.transform('7.25', 1)).toBe(7.3);
    expect(pipe.transform(3, 2)).toBe(3);
  });

  it('rounds to two decimals without a number of decimals', () => {
    expect(pipe.transform(1.23456, undefined)).toBe(1.23);
    expect(pipe.transform(1.23456, '')).toBe(1.23);
  });

  it('shows 0 for no value or one that is no number', () => {
    for (const value of [null, undefined, '', 'abc']) {
      expect(pipe.transform(value, 2)).toBe(0);
    }
  });
});
