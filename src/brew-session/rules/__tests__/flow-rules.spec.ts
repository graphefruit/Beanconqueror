import { counted } from '../../__tests__/brew-in-numbers';
import type { Recording } from '../../__tests__/brew-session-driver';
import filterBrew from '../../__tests__/recordings/filter.json';
import stopAtWeight from '../../__tests__/recordings/stop-at-weight.json';
import { ScaleType } from '../../../classes/devices/types';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { itKnownWrong } from '../../../test-utils/known-wrong';
import {
  flowOfReading,
  flowOfSecond,
  lastAmount,
  secondState,
  type TimedWeight,
} from '../flow-rules';
import { inTenths } from '../scale-reading';
import { inSeconds } from './in-seconds';

const { ESPRESSO, POUR_OVER } = PREPARATION_STYLE_TYPE;

/** Ten readings a second that gain `step` g each, on from `start`. */
const rising = (step: number, start = 20) =>
  Array.from({ length: 10 }, (_, i) => start + (i + 1) * step);

const state = (
  weights: readonly number[],
  style = POUR_OVER,
  scaleType = ScaleType.DECENT,
) => secondState(weights, style, scaleType);

/** Works the flows of a recorded brew out reading by reading, as a brew does; see inSeconds() for `after`. */
function flowsOf(
  recording: Recording,
  style: PREPARATION_STYLE_TYPE,
  after = 0,
) {
  const taken: TimedWeight[] = [];
  const flows: { flow_value: number }[] = [];
  const perSecond: number[] = [];
  let smoothed = 0;
  let count = 0;
  for (const { ms, grams, ended } of inSeconds(recording, after)) {
    if (ended) {
      const flowing = state(ended, style) === 'flowing';
      const flow = flowing ? flowOfSecond(flows, ended.length) : 0;
      perSecond.push(...ended.map(() => flow));
      count = ended.length;
    }
    // As a scale smooths its weight.
    smoothed = grams * 0.3 + smoothed * 0.7;
    taken.push({
      unixTime: ms,
      smoothedWeight: inTenths({ smoothed }).smoothed,
    });
    flows.push({ flow_value: flowOfReading(taken, count).flow });
  }
  return { flows: flows.map(({ flow_value }) => flow_value), perSecond };
}

describe('flow rules', () => {
  it('give a recorded espresso the flows it has as a whole brew', () => {
    // The one that a Sanremo YOU stops at its weight in brew-session.characterization.spec.ts.
    const { flows, perSecond } = flowsOf(
      { readings: stopAtWeight.readings.slice(0, 379) },
      ESPRESSO,
      620,
    );
    expect(counted(flows)).toEqual([379, 85410.262]);
    expect(counted(perSecond)).toEqual([378, 80740.577]);
  });
});

describe('flowOfReading', () => {
  /** Readings every tenth of a second. */
  const weighed = (...smoothed: number[]): TimedWeight[] =>
    smoothed.map((smoothedWeight, i) => ({
      unixTime: i * 100,
      smoothedWeight,
    }));

  it('is the change over the readings of a second, once their number is known', () => {
    const readings = weighed(0, 0, 0.3, 0.6, 0.9, 1.2);
    // From the fourth last reading: 0.9 g in 300 ms.
    const { elapsed, flow } = flowOfReading(readings, 4);
    expect(elapsed).toBe(300);
    expect(flow).toBeCloseTo(3, 10);
  });

  it('is the change since the first reading before, and while none is a second old', () => {
    const readings = weighed(0, 0, 0.3, 0.6, 0.9);
    for (const perSecond of [0, 1, 3]) {
      const { elapsed, flow } = flowOfReading(readings, perSecond);
      expect(elapsed).toBe(400);
      expect(flow).toBeCloseTo(2.25, 10);
    }
  });

  it('is that also when the first second takes longer, as with a machine that reports its shot late', () => {
    expect(flowOfReading(weighed(...rising(1), ...rising(1)), 0).elapsed).toBe(
      1900,
    );
  });

  it('is the change over a quarter of a second at least', () => {
    // A second that a scale was held up in had only four of its 16 readings.
    const readings = Array.from({ length: 10 }, (_, i) => ({
      unixTime: i * 60,
      smoothedWeight: i * 0.3,
    }));
    const { elapsed, flow } = flowOfReading(readings, 4);
    expect(elapsed).toBe(300);
    expect(flow).toBeCloseTo(5, 10);
  });

  it('is the change over a second after one with three readings or less', () => {
    // Two seconds of 10 g/s, and then nothing for as long.
    const poured = rising(1, 0).concat(rising(1, 10));
    const readings = weighed(...poured, ...Array<number>(20).fill(20));
    for (const perSecond of [1, 2, 3]) {
      const flowAt = (count: number) =>
        flowOfReading(readings.slice(0, count), perSecond);
      expect(flowAt(20)).toEqual({ elapsed: 1000, flow: 10 });
      expect(flowAt(25)).toEqual({ elapsed: 1000, flow: 5 });
      expect(flowAt(40)).toEqual({ elapsed: 1000, flow: 0 });
    }
  });

  it('is below zero while the weight falls', () => {
    expect(flowOfReading(weighed(3, 2, 1, 0), 4).flow).toBeCloseTo(-10, 10);
  });

  it('is 0 while the weight stands still, and with the first reading', () => {
    const steady = weighed(20, 20, 20, 20);
    for (let count = 1; count <= steady.length; count++) {
      expect(flowOfReading(steady.slice(0, count), 0).flow).toBe(0);
    }
  });

  it('is 0 without as many readings as the second before had', () => {
    expect(flowOfReading(weighed(1, 2, 3), 9)).toEqual({ elapsed: 0, flow: 0 });
  });

  it('goes by the time between them with the first two readings, too', () => {
    expect(flowOfReading(weighed(0, 0.5), 0)).toEqual({
      elapsed: 100,
      flow: 5,
    });
  });

  describe('with an even flow of 2 g/s whose readings do not all come in time', () => {
    /** A scale that measures `perSecond` times a second; `comes` says when it is heard of what it measured at `ms`. */
    const poured = (
      perSecond: number,
      comes: (ms: number, i: number) => number,
    ): TimedWeight[] => {
      let unixTime = 0;
      return Array.from({ length: perSecond * 8 }, (_, i) => {
        const ms = (i * 1000) / perSecond;
        unixTime = Math.max(unixTime, comes(ms, i));
        return { unixTime, smoothedWeight: ms / 500 };
      });
    };
    /** The highest flow that is worked out from the second second on. */
    const highest = (readings: readonly TimedWeight[], perSecond: number) =>
      Math.max(
        ...readings
          .map((_, i) => flowOfReading(readings.slice(0, i + 1), perSecond))
          .slice(perSecond)
          .map(({ flow }) => flow),
      );

    for (const [apart, silence] of [
      [0, 300],
      [0, 1200],
      [1, 1200],
      [20, 1200],
      [20, 3000],
    ]) {
      it(`has no peak after a scale was held up for ${silence} ms and sends ${apart} ms apart`, () => {
        const readings = poured(10, (ms) => {
          const late = ms > 3000 && ms < 3000 + silence;
          return late ? 3000 + silence + ((ms - 3100) / 100) * apart : ms;
        });
        expect(highest(readings, 10)).toBeLessThan(2.1);
      });
    }

    it('has no peaks with a scale that sends six readings a second in bundles', () => {
      // Now and then one comes only just before the next one.
      const readings = poured(6, (ms, i) => (i % 7 === 2 ? ms + 145 : ms));
      expect(highest(readings, 6)).toBeLessThan(2.1);
    });

    it('goes by all readings of a scale that sends them faster than others', () => {
      const { elapsed, flow } = flowOfReading(
        poured(40, (ms) => ms),
        40,
      );
      expect(elapsed).toBe(975);
      expect(flow).toBeCloseTo(2, 10);
    });

    for (const perSecond of [10, 20, 25, 40, 80]) {
      it(`has it from its fourth reading on with a scale that sends ${perSecond} a second`, () => {
        const readings = poured(perSecond, (ms) => ms);
        for (let count = 4; count <= perSecond; count++) {
          const { flow } = flowOfReading(readings.slice(0, count), 0);
          expect(flow).toBeCloseTo(2, 10);
        }
      });
    }
  });

  it('is 0 while nothing but readings that came together is there', () => {
    const [first, second] = [0, 31].map((unixTime) => ({
      unixTime,
      smoothedWeight: -unixTime / 310,
    }));
    expect(flowOfReading([first, second], 0)).toEqual({ elapsed: 0, flow: 0 });
    // Only the first of them was held up.
    const third = { unixTime: 131, smoothedWeight: -0.1 };
    expect(flowOfReading([first, second, third], 0)).toEqual({
      elapsed: 100,
      flow: 0,
    });
  });

  describe('with readings that a scale was held up with and sends at once', () => {
    /** 2 g/s until they stop after half a second; the five that are missing come `apart` ms after each other. */
    const heldUp = (apart: number): TimedWeight[] => [
      ...weighed(0, 0.2, 0.4, 0.6, 0.8),
      ...[1, 1.2, 1.4, 1.6, 1.8].map((smoothedWeight, i) => ({
        smoothedWeight,
        unixTime: 900 + i * apart,
      })),
    ];

    for (const apart of [0, 1, 20]) {
      it(`goes by the time since the last one before them, ${apart} ms apart`, () => {
        const readings = heldUp(apart);
        for (let count = 6; count <= readings.length; count++) {
          const { flow } = flowOfReading(readings.slice(0, count), 4);
          expect(flow).toBeGreaterThan(0.3);
          expect(flow).toBeLessThan(2.1);
        }
        expect(flowOfReading(readings, 4).elapsed).toBe(500 + 4 * apart);
      });
    }

    it('is 0 as long as there is none before them', () => {
      const [, , , , , ...atOnce] = heldUp(0);
      expect(flowOfReading(atOnce, 0)).toEqual({ elapsed: 0, flow: 0 });
      expect(flowOfReading(atOnce, 4)).toEqual({ elapsed: 0, flow: 0 });
    });
  });

  itKnownWrong(
    'has no peak of 70 g/s or more from a single wrong reading of a pour-over',
    'has peaks of more than 100 g/s',
    () => {
      const weights = [...rising(0.2), -300, ...rising(0.2, 22)];
      const { flows } = flowsOf(
        { readings: weights.map((grams, i) => [i * 100, grams]) },
        POUR_OVER,
      );
      expect(Math.max(...flows)).toBeLessThan(70);
    },
  );
});

describe('secondState', () => {
  it('finds water flowing in a recorded pour-over only while it is poured', () => {
    const seconds = [...inSeconds(filterBrew)].flatMap(({ ended }) =>
      ended ? [state(ended) === 'flowing'] : [],
    );
    const changes = seconds.flatMap((flowing, second) =>
      flowing === (seconds[second - 1] ?? false) ? [] : [second],
    );
    // Four pours, each from its first second to the one after it.
    expect(changes).toEqual([0, 13, 32, 43, 52, 86, 99, 109]);
  });

  it('is flowing while the weight rises steadily', () => {
    for (const style of [ESPRESSO, POUR_OVER]) {
      expect(state(rising(0.1), style)).toBe('flowing');
      expect(state(rising(2), style)).toBe('flowing');
    }
  });

  it('is still without a change, with a single reading and without any', () => {
    for (const style of [ESPRESSO, POUR_OVER]) {
      expect(state(Array<number>(10).fill(20), style)).toBe('still');
      expect(state([20], style)).toBe('still');
      expect(state([], style)).toBe('still');
    }
  });

  it('is implausible when a weight falls or is below zero', () => {
    for (const style of [ESPRESSO, POUR_OVER]) {
      expect(state([21, 22, 23, 22, 22, 22], style)).toBe('implausible');
      expect(state([21, 22, -1, 23, 24, 25], style)).toBe('implausible');
      expect(state([21, 22, -1], style)).toBe('implausible');
      expect(state([-1], style)).toBe('implausible');
    }
  });

  it('is implausible with more than 100 g in a second', () => {
    for (const style of [ESPRESSO, POUR_OVER]) {
      expect(state([0, 1, 2, 100], style)).toBe('flowing');
      expect(state([0, 1, 2, 100.1], style)).toBe('implausible');
    }
  });

  it('is still for a pour-over whose weight did not change for half a second, but not for an espresso', () => {
    const paused = [21, 22, 23, 24, 24, 24, 24, 24, 24];
    expect(state(paused)).toBe('still');
    expect(state(paused, ESPRESSO)).toBe('flowing');
    // Four times the same is not enough.
    expect(state([21, 22, 23, 24, 24, 24, 24, 24])).toBe('flowing');
  });

  it('is still for a pour-over that gains less than 0.5 g, and for an espresso below 0.1 g', () => {
    // Five readings a second, so none is the same as the one before.
    expect(state([0.6, 0.7, 0.8, 0.9, 1])).toBe('still');
    expect(state([0.6, 0.7, 0.8, 0.9, 1], ESPRESSO)).toBe('flowing');
    expect(state([1, 1, 1.05], ESPRESSO)).toBe('still');
    expect(state([1, 1, 1.125], ESPRESSO)).toBe('flowing');
  });

  it('is still for a pour-over that gains 0.5 g only with its last reading', () => {
    expect(state([1, 1.2, 1.4, 1.5])).toBe('still');
    expect(state([1, 1.2, 1.5, 1.6])).toBe('flowing');
    expect(state([1, 1.5], ESPRESSO)).toBe('flowing');
  });

  it('asks a pour-over with two readings a second for 0.5 g as well', () => {
    expect(state([0.2, 0.6])).toBe('still');
    expect(state([1, 2])).toBe('flowing');
  });

  describe('on a Lunar', () => {
    const lunar = (weights: readonly number[], style = POUR_OVER) =>
      state(weights, style, ScaleType.LUNAR);
    const jumpingBack = [21, 22, 23, 22.9, 24, 25, 26, 27, 28, 29];

    it('leaves out a single weight that is too low', () => {
      expect(state(jumpingBack)).toBe('implausible');
      expect(lunar(jumpingBack)).toBe('flowing');
      expect(lunar(jumpingBack, ESPRESSO)).toBe('flowing');
    });

    it('leaves it out as well when the scale stays there for one more reading', () => {
      expect(lunar([21, 22, 23, 22.9, 22.9, 24, 25, 26])).toBe('flowing');
    });

    it('is implausible when the weight goes on falling', () => {
      expect(lunar([21, 22, 23, 22.9, 22.8, 24, 25])).toBe('implausible');
      expect(lunar([21, 22, 23, 22.9])).toBe('implausible');
    });

    it('leaves out a fall before the last reading only from 0.2 g on', () => {
      expect(lunar([20, 22, 24, 23.8, 25])).toBe('flowing');
      expect(lunar([20, 22, 24, 23.9, 25])).toBe('implausible');
    });

    it('takes no amount from a second that was below zero and stands still', () => {
      expect(lunar([1, -1, 2, 2, 2, 2, 2, 2])).toBe('implausible');
      expect(lunar([1, 1, 2, 2, 2, 2, 2, 2])).toBe('still');
    });
  });
});

describe('lastAmount', () => {
  it('is the last weight of a second that is not over', () => {
    expect(lastAmount(30, [30, 30.4, 30.9])).toBe(30.9);
    // A scale is never quite steady.
    expect(lastAmount(30, [30, 30.4, 30.3, 30.5])).toBe(30.5);
    expect(lastAmount(30, [30, 30.4, 30.9, 30.5])).toBe(30.5);
    expect(lastAmount(0, [0, 0.4])).toBe(0.4);
  });

  it('is the amount from before when something was lifted off since', () => {
    expect(lastAmount(30, [30, 30.4, 12])).toBe(30);
    // In the second before.
    expect(lastAmount(30, [12, 12])).toBe(30);
    expect(lastAmount(0, [0, -84])).toBe(0);
    // A cup is often pressed down first.
    expect(lastAmount(33.6, [33.6, 33.9, 34.3, 43.1, 30.5])).toBe(33.6);
  });

  it('is what the second began with when something was put on in it', () => {
    expect(lastAmount(250.4, [250.4, 250.4, 280])).toBe(250.4);
    // 33 g as a scale showed them, one reading after the other.
    const putOn = [11.3, 23.9, 33.5, 39.6, 42.4, 44.6];
    for (let count = 1; count <= putOn.length; count++) {
      expect(lastAmount(11.3, putOn.slice(0, count))).toBe(11.3);
    }
  });

  it('is what the second began with while a hand presses on the scale, and as it lets go', () => {
    expect(lastAmount(250, [250, 290])).toBe(250);
    expect(lastAmount(250, [250, 290, 270])).toBe(250);
    expect(lastAmount(250, [250, 251, 255, 259, 255, 252])).toBe(250);
    expect(lastAmount(250, [250, 251.5, 253, 252.2])).toBe(250);
  });

  it('is the last weight once a hand that pressed in the second before has let go', () => {
    expect(lastAmount(250, [280, 262, 250.6, 250.7])).toBe(250.7);
    expect(lastAmount(33.6, [38, 35, 34.6, 34.7])).toBe(34.7);
  });

  it('is the last weight where water is poured quickly', () => {
    expect(lastAmount(250, [250, 254.5, 259.3])).toBe(259.3);
  });

  it('is of this second also where the ones before brought none', () => {
    expect(lastAmount(30, [150, 151])).toBe(151);
    // As a scale sways that the machine shakes.
    expect(lastAmount(9, [29.3, 29.4, 27, 27.4, 27.8])).toBe(27.8);
  });

  it('is the amount from before without a weight', () => {
    expect(lastAmount(30, [])).toBe(30);
  });
});

describe('flowOfSecond', () => {
  const flows = (...values: number[]) =>
    values.map((flow_value) => ({ flow_value }));

  it('is the mean over the readings of the second only', () => {
    expect(flowOfSecond(flows(50, 50, 4, 5, 6), 3)).toBeCloseTo(5, 10);
  });

  it('is 0 when more would flow back than in', () => {
    expect(flowOfSecond(flows(1, -4), 2)).toBe(0);
  });

  it('is 0 from 70 g/s on', () => {
    expect(flowOfSecond(flows(69.9), 1)).toBe(69.9);
    expect(flowOfSecond(flows(70), 1)).toBe(0);
    expect(flowOfSecond(flows(4, Infinity), 2)).toBe(0);
  });
});
