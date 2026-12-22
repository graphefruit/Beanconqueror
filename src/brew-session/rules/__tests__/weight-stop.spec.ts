import { counted, rounded } from '../../__tests__/brew-in-numbers';
import type { Recording } from '../../__tests__/brew-session-driver';
import fastShot from '../../__tests__/recordings/fast-shot.json';
import gap from '../../__tests__/recordings/gap.json';
import slowScale from '../../__tests__/recordings/slow-scale.json';
import stopAtWeight from '../../__tests__/recordings/stop-at-weight.json';
import { itKnownWrong } from '../../../test-utils/known-wrong';
import { predictStop, slope, type WeightStopTarget } from '../weight-stop';
import { inSeconds } from './in-seconds';

const TARGET: WeightStopTarget = { grams: 36, lag: 0.9, ahead: true };
/** Milliseconds from the tap until the machine of these shots reported them and the clock began. */
const REPORTED_AFTER = 620;

const recorded = (...grams: number[]) =>
  grams.map((actual_weight) => ({ actual_weight }));

/** Asks with each reading of a shot whether it has to end, as a brew does: before the reading is recorded. */
function asked(recording: Recording, target: Partial<WeightStopTarget>) {
  const before: { actual_weight: number }[] = [];
  const answers: ({ ms: number } & ReturnType<typeof predictStop>)[] = [];
  let perSecond = 0;
  for (const { ms, grams, ended } of inSeconds(recording, REPORTED_AFTER)) {
    if (before.length > 0) {
      const all = { ...TARGET, ...target };
      answers.push({
        ms,
        ...predictStop(grams, before, perSecond || before.length, all),
      });
    }
    perSecond = ended?.length ?? perSecond;
    before.push({ actual_weight: grams });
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
    const ask = (target: Partial<WeightStopTarget>, weight = 32) =>
      predictStop(weight, recorded(27, 28, 29, 30, 31), 3, {
        ...TARGET,
        lag: 0.5,
        ...target,
      });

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
    const { sample } = predictStop(3, recorded(0, 0, 0, 1, 2), 6, TARGET);
    // A gram a reading since then; with the readings of 0 g it would be 0.63 g.
    expect(sample.average_flow_rate).toBe(6);
  });

  it('knows no flow from a single weight', () => {
    expect(predictStop(12, [], 4, TARGET).sample.average_flow_rate).toBe(0);
    expect(
      predictStop(12, recorded(0, 0, 0), 4, TARGET).sample.average_flow_rate,
    ).toBe(0);
  });

  itKnownWrong(
    'goes by the last second after one with a single reading as well',
    'takes in all weights of the brew then, so the flow is far too low and the stop late',
    () => {
      const steady = recorded(2, 4, 6, 8, 10, 12, 14, 16, 18, 20);
      expect(predictStop(22, steady, 1, TARGET).sample.average_flow_rate).toBe(
        2,
      );
    },
  );

  it('changes none of the weights it is given', () => {
    const before = recorded(29, 30, 31).map((weight) => Object.freeze(weight));
    Object.freeze(before);
    expect(() => predictStop(32, before, 3, TARGET)).not.toThrow();
  });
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
