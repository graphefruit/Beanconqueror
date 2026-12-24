import { repairCutTimes } from '../cut-time-migration-rules';

/** A brew with the time as cutting its graph stored it in 8.8. */
function cutIn88(lower: number, upper: number) {
  const duration = upper - lower;
  return {
    brew_time: Math.round(duration),
    brew_time_milliseconds: Math.round(duration * 1000),
  };
}

const timed = <S, M>(brew_time: S, brew_time_milliseconds: M) => ({
  brew_time,
  brew_time_milliseconds,
});

describe('repairCutTimes', () => {
  it('gives a cut brew the time it was cut to', () => {
    const brews = [cutIn88(0, 28.5), cutIn88(3.2, 30.6), cutIn88(0, 30)];
    expect(brews[0]).toEqual(timed(29, 28500));

    expect(repairCutTimes(brews)).toBe(3);

    expect(brews).toEqual([timed(28, 500), timed(27, 400), timed(30, 0)]);
  });

  it('knows every cut from one second to five minutes, whatever way its half second was rounded', () => {
    const wrong: string[] = [];
    for (let lower = 0; lower < 10; lower += 0.7) {
      for (let tenths = 10; tenths <= 3000; tenths++) {
        const brew = cutIn88(lower, lower + tenths / 10);
        const repaired = repairCutTimes([brew]);
        if (
          repaired !== 1 ||
          brew.brew_time !== Math.floor(tenths / 10) ||
          brew.brew_time_milliseconds !== (tenths % 10) * 100
        ) {
          wrong.push(`${tenths / 10} s from ${lower}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  it('repairs a half second that was rounded down', () => {
    const brew = timed(28, 28500);

    expect(repairCutTimes([brew])).toBe(1);

    expect(brew).toEqual(timed(28, 500));
  });

  it('takes the time that was typed in after the cut', () => {
    // 8.8 showed 57.5 s; typing 29 s there kept the hidden milliseconds.
    const brews = [
      timed(29.543, 28543),
      timed(28.543, 28543),
      timed(40, 28500),
      timed(20.5, 28500),
    ];

    expect(repairCutTimes(brews)).toBe(4);

    expect(brews).toEqual([
      timed(29, 543),
      timed(28, 543),
      timed(40, 0),
      timed(20, 500),
    ]);
  });

  it('leaves measured and typed times alone, and a cut one whose sum was typed right', () => {
    const brews = [
      timed(28, 500),
      timed(1, 999),
      timed(0, 0),
      timed(57.5, 0),
      timed(0.5, 28500),
      timed(0, 28500),
    ];
    const before = structuredClone(brews);

    expect(repairCutTimes(brews)).toBe(0);

    expect(brews).toEqual(before);
  });

  it('changes nothing in a second run', () => {
    const brews = [cutIn88(0, 28.5), timed(29.543, 28543), timed(31, 250)];
    repairCutTimes(brews);
    const once = structuredClone(brews);

    expect(repairCutTimes(brews)).toBe(0);

    expect(brews).toEqual(once);
  });

  it('changes nothing but the time of a brew', () => {
    const brew = {
      ...cutIn88(0, 28.5),
      note: 'sweet',
      coffee_first_drip_time: 6,
      coffee_first_drip_time_milliseconds: 200,
      config: { uuid: 'a', unix_timestamp: 1 },
    };

    repairCutTimes([brew]);

    expect(brew).toEqual({
      brew_time: 28,
      brew_time_milliseconds: 500,
      note: 'sweet',
      coffee_first_drip_time: 6,
      coffee_first_drip_time_milliseconds: 200,
      config: { uuid: 'a', unix_timestamp: 1 },
    });
  });

  it('skips an empty store and broken entries', () => {
    const brews = [
      null,
      undefined,
      'brew',
      {},
      timed('29', '28500'),
      timed(null, 28500),
      timed(29, null),
      timed(Number.NaN, 28500),
      timed(Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY),
      timed(Number.POSITIVE_INFINITY, 28500),
      timed(29, Number.POSITIVE_INFINITY),
    ];
    const before = structuredClone(brews);

    expect(repairCutTimes([])).toBe(0);
    expect(repairCutTimes(brews)).toBe(0);

    expect(brews).toEqual(before);
  });

  it('finds the few cut brews among 30,000', () => {
    const brews = Array.from({ length: 30_000 }, (_, i) =>
      i % 1000 === 0 ? cutIn88(0, 28.5) : timed(20 + (i % 40), i % 1000),
    );

    expect(repairCutTimes(brews)).toBe(30);
    expect(brews[1000]).toEqual(timed(28, 500));
    expect(brews[1001]).toEqual(timed(21, 1));
  });
});
