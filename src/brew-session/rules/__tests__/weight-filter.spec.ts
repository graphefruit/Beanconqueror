import { counted, least } from '../../__tests__/brew-in-numbers';
import type { Recording } from '../../__tests__/brew-session-driver';
import { RecordedScale } from '../../__tests__/recorded-devices';
import espresso from '../../__tests__/recordings/espresso.json';
import filterBrew from '../../__tests__/recordings/filter.json';
import loadPutOn from '../../__tests__/recordings/load-put-on.json';
import { ScaleType } from '../../../classes/devices/types';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import type { ScaleReading } from '../scale-reading';
import {
  filterWeight,
  MAX_RISE,
  MAX_RISE_BARISTA,
  scaleHasSettled,
  type AcceptedWeight,
  type WeightFilter,
} from '../weight-filter';

const { ESPRESSO, POUR_OVER } = PREPARATION_STYLE_TYPE;

const AN_ESPRESSO: WeightFilter = {
  style: ESPRESSO,
  scaleType: ScaleType.DECENT,
  maxRise: MAX_RISE,
  settled: true,
};
const BARISTA = { maxRise: MAX_RISE_BARISTA };

const weights = (grams: readonly number[]): AcceptedWeight[] =>
  grams.map((weight) => ({ weight }));

/** Filters one reading after the given weights were taken over. */
function filtered(
  reading: Partial<ScaleReading>,
  before: readonly number[],
  filter: Partial<WeightFilter> = {},
) {
  const { actual = 0 } = reading;
  return filterWeight(
    {
      actual,
      old: 0,
      smoothed: actual,
      oldSmoothed: 0,
      notMutatedWeight: actual,
      ...reading,
    },
    weights(before),
    { ...AN_ESPRESSO, ...filter },
  );
}
const weightOf = (...args: Parameters<typeof filtered>) =>
  filtered(...args).reading.actual;

/** Filters one reading after the other, each after those before it. */
function takenOver(
  grams: readonly number[],
  filter: Partial<WeightFilter> = {},
): number[] {
  const taken = [18, 20];
  for (const actual of grams) {
    taken.push(weightOf({ actual }, taken, filter));
  }
  return taken.slice(2);
}

/** Puts a recording on a scale and does at the scale what the filter asks for, as a brew does. */
function weigh(
  { readings }: Recording,
  filter: Partial<WeightFilter> = {},
): ScaleReading[] {
  const scale = new RecordedScale();
  const accepted: (ScaleReading & AcceptedWeight)[] = [];
  scale.flowChange.subscribe((reported) => {
    const { reading, effect } = filterWeight(reported, accepted, {
      ...AN_ESPRESSO,
      ...filter,
    });
    if (effect.oldWeight !== undefined) {
      scale.setOldWeight(effect.oldWeight);
    }
    if (effect.resetSmoothing) {
      scale.resetSmoothedValue();
    }
    accepted.push({ ...reading, weight: reading.actual });
  });
  for (const [, brew] of readings) {
    scale.put({ brew });
    scale.report();
  }
  return accepted;
}
const actual = (readings: readonly ScaleReading[]) =>
  readings.map((reading) => reading.actual);

describe('filterWeight', () => {
  // The pairs are those of the same recordings in brew-session.characterization.spec.ts.
  describe('with a recorded brew', () => {
    it('takes no weight below zero over from a cup that is lifted', () => {
      const readings = weigh(espresso);
      expect(least(readings.map((reading) => reading.notMutatedWeight)))
        .withContext('reported')
        .toBe(-302.2);
      expect(least(actual(readings))).toBe(0);
      expect(counted(actual(readings))).toEqual([331, 1222325.6]);
      expect(counted(readings.map((reading) => reading.old))).toEqual([
        331, 1221626.2,
      ]);
    });

    it('keeps the weight an espresso had when something is put on the scale', () => {
      const taken = actual(weigh(loadPutOn));
      expect(new Set(taken.slice(26, 48))).toEqual(new Set([11.3]));
      expect(counted(taken)).toEqual([279, 1337633.8]);
    });

    it('takes a pour-over over as it is reported', () => {
      expect(actual(weigh(filterBrew, { style: POUR_OVER }))).toEqual(
        filterBrew.readings.map(([, grams]) => grams),
      );
    });
  });

  describe('for an espresso that jumps up', () => {
    it('never takes the jump over, however long it holds: a scale may report a wrong weight', () => {
      expect(takenOver([259, 259, 259, 259, 21])).toEqual([20, 20, 20, 20, 21]);
    });

    it('leaves out a single spike', () => {
      expect(takenOver([259, 21, 22])).toEqual([20, 21, 22]);
    });

    it('takes a rise of 10 g over, and no more', () => {
      expect(takenOver([30, 39.5])).toEqual([30, 39.5]);
      expect(takenOver([30, 40, 50.1])).toEqual([30, 40, 40]);
    });

    it('takes a rise of 5 g over in the barista mode, and no more', () => {
      expect(takenOver([24, 29], BARISTA)).toEqual([24, 29]);
      expect(takenOver([24, 31, 30], BARISTA)).toEqual([24, 24, 24]);
    });

    it('sets the scale back to the weight before', () => {
      const { reading, effect } = filtered({ actual: 259 }, [18, 20]);
      expect(effect).toEqual({ oldWeight: 20, resetSmoothing: false });
      expect(reading.old).toBe(20);
    });

    it('is not checked before two weights are known', () => {
      expect(weightOf({ actual: 259 }, [])).toBe(259);
      expect(weightOf({ actual: 259 }, [18])).toBe(259);
    });
  });

  describe('for an espresso below zero', () => {
    it('keeps the last weight while the weight stood still or rose', () => {
      expect(weightOf({ actual: -25.9 }, [10, 11, 12])).toBe(12);
      const { reading, effect } = filtered({ actual: -5 }, [12, 12, 12]);
      expect(reading.actual).toBe(12);
      expect(reading.old).toBe(12);
      expect(effect.oldWeight).toBe(12);
    });

    it('keeps the last weight when only the last reading fell, or rose again', () => {
      expect(weightOf({ actual: -5 }, [10, 12, 8])).toBe(8);
      expect(weightOf({ actual: -5 }, [12, 8, 9])).toBe(9);
    });

    it('takes the weight over while the cup is being emptied', () => {
      const { reading, effect } = filtered({ actual: -3 }, [12, 8, 4]);
      expect(reading.actual).toBe(-3);
      expect(effect.oldWeight).toBeUndefined();
    });

    it('is not checked before three weights are known', () => {
      expect(weightOf({ actual: -5 }, [20, 18])).toBe(-5);
    });

    it('takes what the scale sent when it sticks below zero', () => {
      const stuck = { actual: -25.9 };
      expect(weightOf({ ...stuck, notMutatedWeight: 0.4 }, [0, 0, 0])).toBe(
        0.4,
      );
      expect(weightOf({ ...stuck, notMutatedWeight: 0 }, [12, 8, 4])).toBe(0);
    });
  });

  it('starts the smoothing anew from 0 g, and not above', () => {
    const smoothed = { smoothed: 3.2, oldSmoothed: 4.1 };
    const empty = filtered({ actual: 0, ...smoothed }, [4, 2, 0]);
    expect(empty.effect.resetSmoothing).toBeTrue();
    expect(empty.reading.smoothed).toBe(0);
    expect(empty.reading.oldSmoothed).toBe(0);

    const weighed = filtered({ actual: 0.1, ...smoothed }, [4, 2, 0]);
    expect(weighed.effect.resetSmoothing).toBeFalse();
    expect(weighed.reading.smoothed).toBe(3.2);
    expect(weighed.reading.oldSmoothed).toBe(4.1);
  });

  it('checks no other brew than an espresso and leaves its scale alone', () => {
    const pourOver = { style: POUR_OVER };
    const untouched = { resetSmoothing: false };
    for (const [reading, before] of [
      [{ actual: 259 }, [18, 20]],
      [{ actual: -5 }, [12, 12, 12]],
      [{ actual: 0 }, [4, 2, 0]],
      [{ actual: -25.9, notMutatedWeight: 0.4 }, [0, 0, 0]],
    ] as const) {
      const { reading: taken, effect } = filtered(reading, before, pourOver);
      expect(taken.actual).toBe(reading.actual);
      expect(effect).toEqual(untouched);
    }
  });

  it('gives the reading in tenths of a gram', () => {
    const { reading } = filtered(
      {
        actual: 20.04,
        old: 19.94,
        smoothed: 20.06,
        oldSmoothed: 19.96,
        notMutatedWeight: 20.04,
      },
      [18, 20],
    );
    expect(reading).toEqual({
      actual: 20,
      old: 19.9,
      smoothed: 20.1,
      oldSmoothed: 20,
      notMutatedWeight: 20,
    });
  });

  it('counts a weight that is missing as 0', () => {
    expect(weightOf({ actual: undefined }, [3, 3, 3])).toBe(0);
    expect(weightOf({ actual: undefined }, [])).toBe(0);
  });

  it('changes neither the reading nor the weights it is given', () => {
    const reading = Object.freeze({ actual: -5, old: 3, smoothed: 2 });
    const before = Object.freeze(weights([12, 12, 12]));
    filterWeight(reading, before, AN_ESPRESSO);
    expect(reading).toEqual({ actual: -5, old: 3, smoothed: 2 });
    expect(before).toEqual(weights([12, 12, 12]));
  });

  describe('on a Lunar', () => {
    const lunar = { scaleType: ScaleType.LUNAR };

    it('takes 5000 g over', () => {
      expect(weightOf({ actual: 5000 }, [4995, 4999], lunar)).toBe(5000);
    });

    it('takes the last weight in place of more, not the old weight of the scale', () => {
      for (const style of [ESPRESSO, POUR_OVER]) {
        const { reading, effect } = filtered(
          { actual: 6553.5, old: 7 },
          [20, 21],
          { ...lunar, style },
        );
        expect(reading.actual).toBe(21);
        expect(reading.old).toBe(7);
        expect(effect.oldWeight).toBeUndefined();
      }
    });

    it('takes the old weight of the scale in place of more while there is no other', () => {
      expect(weightOf({ actual: 6553.5, old: 7 }, [], lunar)).toBe(7);
      expect(weightOf({ actual: 6553.5 }, [], lunar)).toBe(0);
    });

    it('does not take what it sent when it sticks below zero', () => {
      expect(
        weightOf({ actual: -25.9, notMutatedWeight: 0.4 }, [10, 11, 12], lunar),
      ).toBe(12);
    });
  });

  it('takes every weight over until the scale has settled', () => {
    const readings = [60, -84, 0];
    expect(takenOver(readings, { settled: false })).toEqual(readings);
    expect(filtered({ actual: 0 }, [4, 2], { settled: false }).effect).toEqual({
      resetSmoothing: false,
    });
  });
});

describe('scaleHasSettled', () => {
  it('is over the first six whole seconds of the barista mode', () => {
    expect(scaleHasSettled(true, 0)).toBeFalse();
    expect(scaleHasSettled(true, 6)).toBeFalse();
    expect(scaleHasSettled(true, 7)).toBeTrue();
  });

  it('is so from the start in the brew form', () => {
    expect(scaleHasSettled(false, 0)).toBeTrue();
  });
});
