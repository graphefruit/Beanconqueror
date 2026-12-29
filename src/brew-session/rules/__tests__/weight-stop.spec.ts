import { counted, rounded } from '../../__tests__/brew-in-numbers';
import type { Recording } from '../../__tests__/brew-session-driver';
import fastShot from '../../__tests__/recordings/fast-shot.json';
import gap from '../../__tests__/recordings/gap.json';
import slowScale from '../../__tests__/recordings/slow-scale.json';
import stopAtWeight from '../../__tests__/recordings/stop-at-weight.json';
import { BREW_FORM } from '../../brew-modes';
import type { CupWeight } from '../weight-filter';
import {
  predictStop,
  slope,
  staysBelow,
  type WeightStopTarget,
} from '../weight-stop';
import { inSeconds } from './in-seconds';

const TARGET: WeightStopTarget = { grams: 36, lag: 0.9, ahead: true };
const MAX_RISE = BREW_FORM.cup.maxRise;
/** Milliseconds from the tap until the machine of these shots reported them and the clock began. */
const REPORTED_AFTER = 620;

/** Weights that came evenly, `perSecond` a second. */
const evenly = (perSecond: number, ...grams: number[]): CupWeight[] =>
  grams.map((weight, i) => ({ weight, unixTime: (i * 1000) / perSecond }));

/** Asks with the last one of `weights`; the others are recorded already. */
const askWith = (
  weights: CupWeight[],
  perSecond: number,
  target: Partial<WeightStopTarget> = {},
) =>
  predictStop(
    weights.at(-1),
    weights.slice(0, -1),
    perSecond,
    { ...TARGET, ...target },
    MAX_RISE,
  );

/** Asks with each reading of a shot whether it has to end, as a brew does: before the reading is recorded. */
function asked(recording: Recording, target: Partial<WeightStopTarget>) {
  const before: CupWeight[] = [];
  const answers: ({ ms: number } & ReturnType<typeof predictStop>)[] = [];
  let perSecond = 0;
  for (const { ms, grams, ended } of inSeconds(recording, REPORTED_AFTER)) {
    const weight = { weight: grams, unixTime: ms };
    if (before.length > 0) {
      const all = { ...TARGET, ...target };
      answers.push({
        ms,
        ...predictStop(
          weight,
          before,
          perSecond || before.length,
          all,
          MAX_RISE,
        ),
      });
    }
    perSecond = ended?.length ?? perSecond;
    before.push(weight);
  }
  return answers;
}

describe('predictStop', () => {
  // The numbers are those of the same shots in brew-session.characterization.spec.ts.
  for (const { name, recording, target, stop } of [
    {
      name: 'a shot',
      recording: stopAtWeight,
      target: {},
      stop: { ms: 33060, grams: 34.3, flow: 1.9 },
    },
    {
      name: 'a shot of a machine with a longer lag',
      recording: stopAtWeight,
      target: { lag: 1.5 },
      stop: { ms: 32368, grams: 33, flow: 2 },
    },
    {
      name: 'a fast shot',
      recording: fastShot,
      target: {},
      stop: { ms: 8257, grams: 31.9, flow: 4.1 },
    },
    {
      name: 'a shot on a scale that reports four times a second',
      recording: slowScale,
      target: { grams: 60 },
      stop: { ms: 46080, grams: 58.3, flow: 2.45 },
    },
    {
      name: 'a shot with a gap in the readings',
      recording: gap,
      target: {},
      stop: { ms: 30721, grams: 34.3, flow: 1.71 },
    },
  ]) {
    it(`ends ${name} ahead of its target`, () => {
      const { ms, sample } = asked(recording, target).find(({ hit }) => hit);
      expect({
        ms,
        grams: sample.actual_scale_weight,
        flow: rounded(sample.average_flow_rate),
      }).toEqual(stop);
    });
  }

  it('gives the flow all along a shot', () => {
    const answers = asked(stopAtWeight, {});
    expect(
      counted(answers.map(({ sample }) => sample.average_flow_rate)),
    ).toEqual([378, 84257.24]);
  });

  describe('with three readings a second that gain a gram each', () => {
    /** At 32 g and 3 g/s. */
    const ask = (target: Partial<WeightStopTarget>) =>
      askWith(evenly(3, 27, 28, 29, 30, 31, 32), 3, { lag: 0.5, ...target });

    it('adds what flows until the stop works to the weight', () => {
      // 32 g + 3 g/s × (0.33 s until the next reading + 0.5 s)
      expect(ask({ grams: 34.4 }).hit).toBeTrue();
      expect(ask({ grams: 34.5 }).hit).toBeFalse();
    });

    it('ends the shot earlier for a longer lag', () => {
      expect(ask({ grams: 35, lag: 0.5 }).hit).toBeFalse();
      expect(ask({ grams: 35, lag: 1 }).hit).toBeTrue();
    });

    it('ends it at the weight itself where it does not look ahead, and still keeps the prediction', () => {
      expect(ask({ grams: 32, ahead: false }).hit).toBeTrue();
      const early = ask({ grams: 32.1, ahead: false });
      expect(early.hit).toBeFalse();
      expect(early.sample.calc_exceeds_weight).toBeTrue();
    });

    it('never ends a shot without a target', () => {
      expect(ask({ grams: undefined }).hit).toBeFalse();
      expect(ask({ grams: undefined, ahead: false }).hit).toBeFalse();
    });

    it('says what the answer follows from, in the fields of the stored graph', () => {
      const { sample } = ask({ grams: 36 });
      expect(Object.keys(sample)).toEqual([
        'target_weight',
        'lag_time',
        'last_flow_value',
        'actual_scale_weight',
        'calc_lag_time',
        'calc_exceeds_weight',
        'avg_flow_lag_residual_time',
        'residual_lag_time',
        'average_flow_rate',
      ]);
      expect(sample).toEqual({
        target_weight: 36,
        lag_time: 0.33,
        last_flow_value: 0,
        actual_scale_weight: 32,
        calc_lag_time: jasmine.any(Number),
        calc_exceeds_weight: false,
        avg_flow_lag_residual_time: jasmine.any(Number),
        residual_lag_time: 0.5,
        average_flow_rate: 3,
      });
      expect(sample.calc_lag_time).toBeCloseTo(0.83, 10);
      expect(sample.avg_flow_lag_residual_time).toBeCloseTo(2.49, 10);
    });
  });

  it('does not count readings from before the coffee came', () => {
    const { sample } = askWith(evenly(6, 0, 0, 0, 1, 2, 3), 6);
    // A gram a reading since then; with the readings of 0 g it would be 0.63 g.
    expect(sample.average_flow_rate).toBe(6);
  });

  it('knows no flow from a single weight', () => {
    for (const weights of [evenly(4, 12), evenly(4, 0, 0, 0, 12)]) {
      expect(askWith(weights, 4).sample.average_flow_rate).toBe(0);
    }
  });

  describe('once the scale was held up', () => {
    /** 2 g/s, ten weights a second, up to `ms`; `came` says when one came, if at all. */
    const poured = (
      ms: number,
      came: (ms: number) => number | undefined,
    ): CupWeight[] =>
      Array.from({ length: ms / 100 + 1 }, (_, i) => ({
        weight: i / 5,
        unixTime: came(i * 100),
      })).filter(({ unixTime }) => unixTime !== undefined);
    /** All but the first one of second 9 come with the first one of second 10, or never. */
    const inSecond9 = (ms: number) => ms > 9000 && ms < 10_000;
    const atOnce = (ms: number) => (inSecond9(ms) ? 10_000 : ms);
    const lost = (ms: number) => (inSecond9(ms) ? undefined : ms);

    for (const { when, weights, perSecond } of [
      {
        when: 'with the first reading',
        weights: poured(10_000, lost),
        perSecond: 10,
      },
      {
        when: 'in the second after one with a single reading',
        weights: poured(10_400, lost),
        perSecond: 1,
      },
      {
        when: 'in that second, with all that were held up',
        weights: poured(10_400, atOnce),
        perSecond: 1,
      },
      {
        when: 'in the second after all of them',
        weights: poured(11_200, atOnce),
        perSecond: 19,
      },
      {
        when: 'with the first reading after three seconds',
        weights: poured(10_000, (ms) =>
          ms > 7000 && ms < 10_000 ? undefined : ms,
        ),
        perSecond: 10,
      },
    ]) {
      it(`goes by the time that lies between the weights, ${when}`, () => {
        const { sample } = askWith(weights, perSecond);
        expect(sample.average_flow_rate).toBeCloseTo(2, 1);
        expect(sample.lag_time).toBeLessThan(0.3);
      });
    }

    it('goes by their number again three seconds later', () => {
      const slower = poured(13_100, lost).map((weight, i, all) =>
        // The last one gains more than its time explains; a line through ten weights takes half of it.
        i === all.length - 1
          ? { ...weight, weight: weight.weight + 1 }
          : weight,
      );
      expect(askWith(slower, 10).sample.average_flow_rate).toBeCloseTo(2.5, 1);
    });

    it('goes by their number as well when the clock of the device was set back meanwhile', () => {
      const setBack = poured(10_400, (ms) =>
        ms > 10_000 ? ms - 5000 : lost(ms),
      );
      // By the time, all that was poured in six seconds would have come in one.
      expect(askWith(setBack, 4).sample.average_flow_rate).toBe(0.8);
    });
  });

  it('goes by the last second also where one has a single reading', () => {
    const { sample } = askWith(
      evenly(1, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20),
      1,
    );
    expect(sample.average_flow_rate).toBe(2);
    expect(sample.lag_time).toBe(1);
  });

  it('goes by the time in the second after the first one when that had a single reading', () => {
    // 1.5 g/s from 0.9 s on; the clock of the brew has just come to second 2.
    const weights = evenly(4, 0, 0.375, 0.75, 1.125, 1.5, 1.875);
    expect(askWith(weights, 1).sample.average_flow_rate).toBe(1.5);
    // None of them is a second old yet.
    const { sample } = askWith(weights.slice(0, 4), 1);
    expect(sample.average_flow_rate).toBe(0);
  });

  it('takes no jump of the weight for a flow', () => {
    // Taken over again after a gap: only the weights since then tell how the coffee flows.
    expect(askWith(evenly(3, 12, 12, 31, 32), 3).sample.average_flow_rate).toBe(
      3,
    );
    expect(askWith(evenly(3, 12, 12, 12, 32), 3).sample.average_flow_rate).toBe(
      0,
    );
  });

  it('takes none for a flow either where it goes by the time', () => {
    const heldUp = [
      { weight: 20, unixTime: 0 },
      ...[20, 20, 20, 20, 36, 36.2].map((weight, i) => ({
        weight,
        unixTime: 2000 + i * 250,
      })),
    ];
    expect(askWith(heldUp, 4).sample.average_flow_rate).toBeLessThan(1);
  });

  it('changes none of the weights it is given', () => {
    const [last, ...before] = evenly(3, 29, 30, 31, 32)
      .reverse()
      .map((weight) => Object.freeze(weight));
    Object.freeze(before.reverse());
    expect(() => predictStop(last, before, 3, TARGET, MAX_RISE)).not.toThrow();
  });
});

describe('staysBelow', () => {
  for (const [what, grams, isTared] of [
    ['nothing yet', [], false],
    ['a cup', [80, 80, 80, 80], false],
    ['0 g by the driver and the cup by the scale', [80, 0, 80, 80], false],
    ['two weights of the tared cup', [80, 80, 0, 0], false],
    ['three of them', [80, 80, 0, 0, 0], true],
    ['the first drops', [0.4, 1.1, 2], true],
    ['the target itself', [0, 0, 36], false],
  ] as const) {
    it(`${isTared ? 'tells' : 'does not tell'} that a cup is tared by ${what}`, () => {
      expect(staysBelow(36, evenly(10, ...grams))).toBe(isTared);
    });
  }
});

describe('slope', () => {
  const from = (x: number, ...weights: number[]) =>
    weights.map((weight, i) => [x + i, weight] as const);
  // As the package regression-js gave them, with which the stop at weight was tried out.
  for (const [what, points, expected] of [
    ['a line', from(0, 29, 30, 31, 32), 1],
    ['weights around a line', from(0, 10.1, 10.3, 10.4, 10.8, 10.9), 0.21],
    ['weights with a hole', [...from(4, 0.3, 0.7), ...from(9, 2.1)], 0.36],
    ['a weight that stands still', from(0, 34.3, 34.3, 34.3), 0],
    ['a weight that falls', from(0, 12, 8, 4.5), -3.75],
    ['a rise of half a hundredth', from(0, 1, 1.01, 1.01), 0.01],
    ['a single point', from(7, 31.9), 0],
    ['points at one place', [...from(0, 5), ...from(0, 9)], 0],
  ] as const) {
    it(`of ${what} is ${expected}`, () => {
      expect(slope(points)).toBe(expected);
    });
  }
});
