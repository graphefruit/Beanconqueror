import {
  liveAxisPicks,
  liveHeaderHeight,
  liveSidePadding,
  liveSplits,
  liveTimeHeight,
} from '../live-axes';

describe('live axes', () => {
  it('writes weight on the left and one other axis on the right, pressure first', () => {
    expect(
      liveAxisPicks(['weight', 'flow', 'pressure', 'temperature']),
    ).toEqual({ left: 'weight', right: 'pressure' });
    expect(liveAxisPicks(['weight', 'temperature', 'flow'])).toEqual({
      left: 'weight',
      right: 'flow',
    });
    expect(liveAxisPicks(['custom:a', 'water'])).toEqual({ right: 'water' });
    expect(liveAxisPicks(['weight'])).toEqual({ left: 'weight' });
    expect(liveAxisPicks([])).toEqual({});
  });

  it('marks zero, middle and highest value', () => {
    expect(liveSplits(0, 50)).toEqual([0, 25, 50]);
    expect(liveSplits(0, 9)).toEqual([0, 4.5, 9]);
  });

  it('keeps the room of the concept frame around the plot', () => {
    expect(liveSidePadding('left', false)).toBe(48);
    expect(liveSidePadding('right', false)).toBe(52);
    expect(liveSidePadding('left', true)).toBe(16);
    expect(liveSidePadding('right', true)).toBe(16);
    expect(liveHeaderHeight(14)).toBeCloseTo(26.2, 6);
    expect(liveTimeHeight(14)).toBeCloseTo(24.2, 6);
  });
});
