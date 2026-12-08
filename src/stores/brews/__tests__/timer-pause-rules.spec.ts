import {
  axisSeconds,
  cutPauses,
  readPauses,
  wholeSecondPauseStart,
} from '../timer-pause-rules';

describe('timer pause rules', () => {
  const pauses = [
    { start: 10, duration: 5 },
    { start: 30, duration: 2.5 },
  ];

  it('moves a timer time by the pauses that began before it', () => {
    expect(axisSeconds(4, pauses)).toBe(4);
    expect(axisSeconds(10, pauses)).toBe(10);
    expect(axisSeconds(12, pauses)).toBe(17);
    expect(axisSeconds(31, pauses)).toBe(38.5);
  });

  it('moves a whole-second mark in the second of the pause only when it came after', () => {
    // Paused at 10.7 s, a drip at 10.9 s after the resume is stored as 10 as well.
    const after = [{ start: wholeSecondPauseStart(10, []), duration: 30 }];
    expect(axisSeconds(10, after)).toBe(40);
    expect(axisSeconds(9, after)).toBe(9);
    // A bloom at 10.2 s, before the pause, keeps its place.
    const before = [{ start: wholeSecondPauseStart(10, [10]), duration: 30 }];
    expect(axisSeconds(10, before)).toBe(10);
    expect(axisSeconds(11, before)).toBe(41);
  });

  it('leaves a time as it is without pauses, as in older brews', () => {
    expect(axisSeconds(12, [])).toBe(12);
  });

  it('reads the valid pauses of a stored flow in order', () => {
    expect(readPauses(undefined)).toEqual([]);
    expect(readPauses('x')).toEqual([]);
    expect(
      readPauses([
        { start: 30, duration: 2.5 },
        null,
        { start: '5', duration: 1 },
        { start: 8, duration: 0 },
        { start: 10, duration: 5 },
      ]),
    ).toEqual(pauses);
  });

  it('keeps the pauses a cut keeps, moved with it', () => {
    expect(cutPauses(pauses, 12, 40)).toEqual([{ start: 18, duration: 2.5 }]);
    expect(cutPauses(pauses, 10, 20)).toEqual([{ start: 0, duration: 5 }]);
    expect(cutPauses(undefined, 0, 20)).toBeUndefined();
  });
});
