import {
  NO_SCALE_TAKES,
  scaleReading,
  scaleTake,
  ScaleTakes,
  scaleTakesWithoutPart,
} from '../brew-bean-scale-rules';

/** Takes the readings one after the other, with the readings in between. */
function weigh(
  steps: readonly (
    { readonly part: number; readonly shows: number } | number
  )[],
  takes: ScaleTakes = NO_SCALE_TAKES,
): number[] {
  const taken: number[] = [];
  for (const step of steps) {
    if (typeof step === 'number') {
      takes = scaleReading(takes, step);
    } else {
      const take = scaleTake(takes, step.part, step.shows);
      taken.push(take.grams);
      takes = take.takes;
    }
  }
  return taken;
}

describe('brew bean scale rules', () => {
  it('gives each bean weighed into the same cup without taring its own grams', () => {
    expect(
      weigh([
        { part: 0, shows: 9 },
        12,
        { part: 1, shows: 18 },
        { part: 2, shows: 25.5 },
      ]),
    ).toEqual([9, 9, 7.5]);
  });

  it('says what it took off the reading', () => {
    const first = scaleTake(NO_SCALE_TAKES, 0, 9);
    const second = scaleTake(first.takes, 1, 18);

    expect(first.minus).toBe(0);
    expect(second).toEqual(
      jasmine.objectContaining({ grams: 9, reading: 18, minus: 9 }),
    );
  });

  it('counts from 0 again once the scale was tared in between', () => {
    expect(weigh([{ part: 0, shows: 9 }, 0, { part: 1, shows: 8 }])).toEqual([
      9, 8,
    ]);
  });

  it('counts from 0 for a second bean heavier than the first after taring', () => {
    expect(
      weigh([{ part: 0, shows: 9 }, 0.1, 6, { part: 1, shows: 12 }]),
    ).toEqual([9, 12]);
  });

  it('counts from 0 when the reading is below the last take, without readings between', () => {
    expect(
      weigh([
        { part: 0, shows: 9 },
        { part: 1, shows: 7 },
      ]),
    ).toEqual([9, 7]);
  });

  it('takes no scale jitter for taring', () => {
    expect(weigh([{ part: 0, shows: 9 }, 8.7, { part: 1, shows: 18 }])).toEqual(
      [9, 9],
    );
  });

  it('corrects a bean taken again from where it counted before', () => {
    expect(
      weigh([
        { part: 0, shows: 9 },
        { part: 1, shows: 18 },
        17.5,
        { part: 1, shows: 17.5 },
        { part: 0, shows: 17.5 },
      ]),
    ).toEqual([9, 9, 8.5, 0]);
    expect(
      weigh([
        { part: 0, shows: 9 },
        { part: 0, shows: 9.4 },
      ]),
    ).toEqual([9, 9.4]);
  });

  it('counts a bean taken again after taring from 0', () => {
    expect(
      weigh([
        { part: 0, shows: 9 },
        { part: 1, shows: 18 },
        0,
        { part: 1, shows: 9.2 },
      ]),
    ).toEqual([9, 9, 9.2]);
  });

  it('takes the beans in any order of the tabs', () => {
    expect(
      weigh([
        { part: 2, shows: 5 },
        { part: 0, shows: 14 },
        { part: 1, shows: 20 },
      ]),
    ).toEqual([5, 9, 6]);
  });

  it('starts again from 0 once the app tared the scale', () => {
    const first = scaleTake(NO_SCALE_TAKES, 0, 9);

    // The app tares by starting with no takes.
    expect(scaleTake(NO_SCALE_TAKES, 1, 18).grams).toBe(18);
    expect(scaleTake(first.takes, 1, 18).grams).toBe(9);
  });

  it('takes no gram for nothing, an invalid or a negative reading', () => {
    expect(weigh([{ part: 0, shows: 0 }])).toEqual([0]);
    expect(weigh([{ part: 0, shows: NaN }])).toEqual([0]);
    expect(weigh([{ part: 0, shows: Infinity }])).toEqual([0]);
    expect(weigh([{ part: 0, shows: -2 }])).toEqual([0]);
    expect(weigh([{ part: 0, shows: 9 }, NaN, { part: 1, shows: 18 }])).toEqual(
      [9, 9],
    );
  });

  it('rounds to the hundredth', () => {
    expect(
      weigh([
        { part: 0, shows: 9.1 },
        { part: 1, shows: 18.3 },
      ]),
    ).toEqual([9.1, 9.2]);
  });

  describe('when a part is removed', () => {
    const takenFor = (_part: number): ScaleTakes =>
      scaleTake(NO_SCALE_TAKES, _part, 9).takes;

    it('moves the later part up', () => {
      expect(scaleTakesWithoutPart(takenFor(2), 0).part).toBe(1);
    });

    it('keeps an earlier part', () => {
      expect(scaleTakesWithoutPart(takenFor(0), 1)).toEqual(takenFor(0));
    });

    it('forgets the part removed, but not what is on the scale', () => {
      const takes = scaleTakesWithoutPart(takenFor(1), 1);

      expect(takes.part).toBeUndefined();
      expect(scaleTake(takes, 0, 18).grams).toBe(9);
    });

    it('keeps no takes as they are', () => {
      expect(scaleTakesWithoutPart(NO_SCALE_TAKES, 0)).toBe(NO_SCALE_TAKES);
    });
  });
});
