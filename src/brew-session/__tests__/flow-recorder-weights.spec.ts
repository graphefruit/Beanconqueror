import { BrewFlow } from '../../classes/brew/brewFlow';
import { ScaleType } from '../../classes/devices/types';
import { averageScaleFlow } from '../../stores/brews/flow-stats-rules';
import { BREW_FORM } from '../brew-modes';
import { FlowRecorder, type WeightSource } from '../flow-recorder';
import type { ScaleReading } from '../rules/scale-reading';
import { filterWeight } from '../rules/weight-filter';
import { predictStop } from '../rules/weight-stop';
import { inNumbers, rounded } from './brew-in-numbers';
import type { Recording } from './brew-session-driver';
import { RecordedScale } from './recorded-devices';
import {
  drawnFrom,
  drawnOf,
  ESPRESSO,
  POUR_OVER,
  RecorderByHand,
  steady,
} from './recorder-by-hand';
import filterBrew from './recordings/filter.json';
import stopAtWeight from './recordings/stop-at-weight.json';

/** What the recorder makes of the weights of a brew; for all else see flow-recorder.spec.ts. */
describe('FlowRecorder with weights', () => {
  let brew: RecorderByHand;
  let recorder: FlowRecorder;

  const use = (startedAt?: Date) => {
    brew = new RecorderByHand(startedAt?.getTime());
    recorder = brew.recorder;
  };
  beforeEach(() => use());

  const flows = () =>
    recorder.flow.realtimeFlow.map(({ flow_value }) => rounded(flow_value));

  // The pairs are those of the same recordings in brew-session.characterization.spec.ts.
  describe('of a recorded brew', () => {
    /** Puts it on a scale; every reading goes through filter, prediction and recorder, as in a brew. */
    function play(
      { readings }: Recording,
      source: WeightSource,
      {
        reportedAfter = 0,
        target,
      }: { reportedAfter?: number; target?: number } = {},
    ): void {
      const scale = new RecordedScale();
      scale.flowChange.subscribe((reported) => {
        const { reading, effect } = filterWeight(reported, recorder.accepted, {
          ...source,
          maxRise: BREW_FORM.cup.maxRise,
          settled: true,
          now: recorder.now,
        });
        if (effect.resetSmoothing) {
          scale.resetSmoothedValue();
        }
        const { accepted, now, readingsPerSecond } = recorder;
        if (target && accepted.length > 0) {
          const { sample } = predictStop(
            { weight: reading.actual, unixTime: now },
            accepted,
            readingsPerSecond,
            { grams: target, lag: 0.9, ahead: true },
            BREW_FORM.cup.maxRise,
          );
          recorder.prediction(sample, scale.getScaleType());
        }
        recorder.weight(reading, source, reported.actual);
      });
      const begin = brew.now;
      for (const [ms, grams] of readings) {
        brew.at(Math.max(0, ms - reportedAfter));
        brew.now = begin + ms;
        scale.put({ brew: grams });
        scale.report();
      }
    }

    it('makes the graph of the whole brew', () => {
      play(filterBrew, POUR_OVER);
      expect(inNumbers(recorder.flow)).toEqual({
        readAt: [1492, 110871961350],
        weightTime: [1492, 110269283.98],
        weight: [1492, 641674654.5],
        weightBefore: [1492, 641294325.5],
        smoothed: [1492, 640782822],
        raw: [1492, 641674654.5],
        flow: [1492, 3839668.261],
        flowPerSecond: [1488, 3624112.995],
      });
      expect(drawnFrom(brew.chart)).toEqual(drawnOf(recorder.flow));
    });

    it('makes it with its predictions, too, where a machine reports the shot a moment after the start', () => {
      // The brew ends with the 379th reading.
      const recording = { readings: stopAtWeight.readings.slice(0, 379) };
      play(recording, ESPRESSO, { reportedAfter: 620, target: 36 });
      expect(inNumbers(recorder.flow)).toEqual({
        readAt: [379, 1807318647],
        weightTime: [379, 1723084.96],
        weight: [379, 1543085.4],
        weightBefore: [379, 1534808.4],
        smoothed: [379, 1523543],
        raw: [379, 1543085.4],
        flow: [379, 85410.262],
        flowPerSecond: [378, 80740.577],
        predictedFlow: [378, 84257.24],
      });
    });
  });

  describe('a weight', () => {
    it('is stored in tenths of a gram, and its flow with it', () => {
      brew.weigh(0, [1]);
      brew.at(100);
      const recorded = recorder.weight(
        {
          actual: 1.449,
          old: 1.04,
          smoothed: 1.26,
          oldSmoothed: 1.149,
          notMutatedWeight: 1.4501,
        },
        POUR_OVER,
      );

      expect(recorded).toEqual({ weight: 1.4, isAmount: false });
      expect(recorder.flow.weight[1]).toEqual({
        timestamp: '08:00:00.100',
        brew_time: '0.1',
        actual_weight: 1.4,
        old_weight: 1,
        actual_smoothed_weight: 1.3,
        old_smoothed_weight: 1.1,
        not_mutated_weight: 1.5,
      } as BrewFlow['weight'][number]);
      const { flow_value, ...flow } = recorder.flow.realtimeFlow[1];
      expect(rounded(flow_value)).toBe(3);
      expect(flow).toEqual({
        brew_time: '0.1',
        timestamp: '08:00:00.100',
        smoothed_weight: 1.3,
        timestampdelta: 100,
      });
    });

    it('counts as 0 where a device leaves it out', () => {
      recorder.weight({ actual: 12.3, smoothed: undefined }, POUR_OVER);
      expect(recorder.flow.weight[0]).toEqual(
        jasmine.objectContaining({
          actual_weight: 12.3,
          old_weight: 0,
          actual_smoothed_weight: 0,
          not_mutated_weight: 0,
        }),
      );
    });

    it('stays as it is for whoever else gets it', () => {
      const reading = Object.freeze(steady(1.234));
      expect(() => recorder.weight(reading, POUR_OVER)).not.toThrow();
      expect(() => recorder.secondWeight(reading)).not.toThrow();
    });

    it('is one of those that the filter and the prediction of the stop go by', () => {
      expect(recorder.accepted).toEqual([]);
      expect(recorder.readingsPerSecond).toBe(0);

      brew.weigh(0, [1, 2]);
      recorder.weight({ actual: 3.04, smoothed: 1.5 }, POUR_OVER);
      expect(recorder.accepted.map(({ weight }) => weight)).toEqual([1, 2, 3]);
      // Those so far, until there was a whole second.
      expect(recorder.readingsPerSecond).toBe(3);

      brew.weigh(1000, [4, 5]);
      expect(recorder.readingsPerSecond).toBe(3);
      brew.weigh(2000, [6]);
      expect(recorder.readingsPerSecond).toBe(2);
    });

    it('costs the same however long the brew runs', () => {
      let read = 0;
      const watched = <T extends object>(series: T[]): T[] =>
        new Proxy(series, {
          get: (target, key) => {
            read += typeof key === 'string' && /^\d+$/.test(key) ? 1 : 0;
            return Reflect.get(target, key) as unknown;
          },
        });
      const flow = new BrewFlow();
      flow.weight = watched(flow.weight);
      flow.realtimeFlow = watched(flow.realtimeFlow);
      flow.waterFlow = watched(flow.waterFlow);
      recorder.load(flow);
      const ofTenSeconds = (from: number) => {
        read = 0;
        brew.timesAsked = 0;
        const { version } = brew.chart;
        brew.pour(from, 10, 0.2, from / 500);
        recorder.averageFlow();
        const drawn = brew.chart.version - version;
        return { read, timesAsked: brew.timesAsked, drawn };
      };
      ofTenSeconds(0);
      const early = ofTenSeconds(10_000);
      brew.pour(20_000, 180, 0.2, 40);

      expect(ofTenSeconds(200_000)).toEqual(early);
      // The flows of a second once, at its end; with each weight the clock and
      // the time once, and three samples to draw.
      expect(early).toEqual({ read: 100, timesAsked: 200, drawn: 300 });
    });
  });

  describe('a second', () => {
    it('is over with the first weight after it, which still counts to it', () => {
      brew.weigh(700, [0, 1, 2, 3, 4]);
      expect(recorder.flow.weight.map(({ brew_time }) => brew_time)).toEqual([
        ...['0.0', '0.1', '0.2', '0.3'],
        '1.1',
      ]);
    });

    it('has the flow of all its weights, once it is over', () => {
      brew.pour(0, 1, 0.5);
      expect(recorder.flow.waterFlow).toEqual([]);

      brew.weigh(1000, [5]);

      const [first, ...others] = recorder.flow.waterFlow;
      // 5 g/s with each but the first weight.
      expect({ ...first, value: rounded(first.value) }).toEqual({
        brew_time: '0',
        timestamp: '08:00:01.000',
        value: 4.5,
      });
      expect(others).toEqual(Array(9).fill(first));
      expect(brew.chart.length('flowPerSecond')).toBe(10);
    });

    it('has the same flow where a sensor reports first after it, as beside a machine that weighs', () => {
      /** What becomes of the weights of three seconds, each of which begins with `sensor`. */
      const recordAfter = (sensor: () => void) => {
        use();
        let grams = 0;
        const weights = [0, 1, 2].flatMap((second) => {
          brew.at(second * 1000);
          sensor();
          const step = (second + 1) / 10;
          return brew.weigh(
            second * 1000 + 5,
            Array.from({ length: 10 }, () => (grams += step)),
          );
        });
        const flows = recorder.flow.waterFlow.map(({ brew_time, value }) => [
          brew_time,
          value,
        ]);
        return { weights, flows, average: recorder.averageFlow() };
      };

      const alone = recordAfter(() => undefined);
      expect(alone.flows.length).toBe(20);
      const beside = () => recorder.temperature({ actual: 93, old: 93 }, true);
      expect(recordAfter(beside)).toEqual(alone);
    });

    for (const [where, sensorGoesOn] of [
      ['while a sensor goes on', true],
      ['where nothing else measures', false],
    ] as const) {
      describe(`in which the scale is lost ${where}`, () => {
        beforeEach(() => {
          brew.pour(0, 9, 0.2);
          brew.weigh(9000, [18, 18.2]);
          for (let ms = 9200; sensorGoesOn && ms < 14_000; ms += 100) {
            brew.at(ms);
            recorder.pressure({ actual: 9, old: 9 }, true);
          }
        });

        it('takes in nothing of the one in which the scale comes back', () => {
          const [back] = brew.weigh(14_700, [29.4, 29.6, 29.8]);
          brew.weigh(15_000, [30]);
          expect(back).toEqual({ weight: 29.4, isAmount: true });
          const { waterFlow } = recorder.flow;
          expect(waterFlow.slice(90).map(({ brew_time }) => brew_time)).toEqual(
            ['9', '9', '14', '14', '14'],
          );
        });

        it('leaves the brew its last weight as the amount when the scale stays away', () => {
          expect(recorder.lastAmount()).toBe(18.2);
        });

        it('does not count as a whole one, as the one in which the scale comes back', () => {
          brew.weigh(14_700, [29.4, 29.6, 29.8]);
          expect(recorder.readingsPerSecond).toBe(10);
          brew.weigh(15_000, [30, 30.2, 30.4, 30.6, 30.8, 31, 31.2, 31.4]);
          expect(recorder.readingsPerSecond).toBe(10);
          // Over ten weights and the gap, and never since the start.
          const { realtimeFlow } = recorder.flow;
          const spans = realtimeFlow
            .slice(92)
            .map(({ timestampdelta }) => timestampdelta);
          expect(Math.max(...spans)).toBeLessThan(6500);

          brew.weigh(16_000, [32]);
          expect(recorder.readingsPerSecond).toBe(8);
        });

        it('leaves nothing of that to the next brew', () => {
          brew.weigh(14_700, [29.4]);
          brew.throwAway();
          brew.pour(0, 1, 0.2);
          brew.weigh(1000, [2]);
          expect(recorder.readingsPerSecond).toBe(10);
        });
      });
    }

    it('in which the first weight comes has the same flow beside a sensor as without one', () => {
      const flowsOf = (besideSensor: boolean) => {
        use();
        for (let ms = 0; besideSensor && ms < 12_500; ms += 100) {
          brew.at(ms);
          // The scale is there, but reports only what changes.
          recorder.pressure({ actual: 9, old: 9 }, false);
        }
        // Faster and faster, so each span has a flow of its own.
        brew.weigh(
          12_500,
          Array.from({ length: 30 }, (_, i) => i ** 2 / 10),
        );
        return flows();
      };
      expect(flowsOf(true)).toEqual(flowsOf(false));
    });

    it('makes the weight after it the amount of the brew, unless it cannot be right', () => {
      const recorded = [
        ...brew.weigh(800, [1, 2]),
        ...brew.weigh(1000, [3, 4, 2]),
        ...brew.weigh(2000, [5, 6]),
        ...brew.weigh(3000, [6, 6]),
        ...brew.weigh(4000, [6]),
      ];
      expect(recorded.map(({ isAmount }) => isAmount)).toEqual([
        ...[false, false],
        ...[true, false, false],
        // 2 g came after 4 g.
        ...[false, false],
        ...[true, false],
        // Nothing has come, which can be right.
        true,
      ]);
    });

    it('makes a weight that is lower than the amount the new one only once the scale has shown it for a second', () => {
      const amounts = (ms: number, grams: number[], source = ESPRESSO) =>
        brew
          .weigh(ms, grams, source)
          .filter(({ isAmount }) => isAmount)
          .map(({ weight }) => weight);
      expect(amounts(0, [20, 20])).toEqual([]);
      expect(amounts(1000, [20, 20])).toEqual([20]);
      // On its way down as the second begins, then somebody has tared it.
      expect(amounts(2000, [12, 12])).toEqual([]);
      expect(amounts(3000, [12.5, 13])).toEqual([12.5]);
      expect(recorder.amount).toBe(12.5);
    });

    it('makes none of a weight that is held in place of what the scale says', () => {
      brew.weigh(0, [20, 20], ESPRESSO);
      brew.weigh(1000, [20, 20], ESPRESSO);
      for (const ms of [2000, 2100, 3000, 3100, 4000]) {
        brew.at(ms);
        recorder.weight(steady(12), ESPRESSO, -80);
      }
      expect(recorder.amount).toBe(20);
    });

    it('is judged by the scale and the kind of brew there are at its end', () => {
      const jumpingBack = [21, 22, 23, 22.9, 24, 25];
      const lunar = { ...POUR_OVER, scaleType: ScaleType.LUNAR };
      brew.weigh(0, jumpingBack);
      expect(brew.weigh(1000, [26])[0].isAmount).toBeFalse();
      brew.throwAway();
      brew.weigh(0, jumpingBack);
      expect(brew.weigh(1000, [26], lunar)[0].isAmount).toBeTrue();

      // So little flows only in an espresso.
      for (const [source, flowing] of [
        [ESPRESSO, true],
        [POUR_OVER, false],
      ] as const) {
        brew.throwAway();
        brew.weigh(0, [1, 1.1, 1.2, 1.3]);
        brew.weigh(1000, [1.4], source);
        expect(recorder.flow.waterFlow[0].value > 0).toBe(flowing);
      }
    });
  });

  describe('the amount when the weights end', () => {
    it('is what the running second has added, once', () => {
      brew.weigh(800, [1, 2]);
      brew.weigh(1000, [3, 4, 5]);
      expect(recorder.amount).toBe(3);
      expect(recorder.lastAmount()).toBe(5);
      expect(recorder.amount).toBe(5);
      expect(recorder.lastAmount()).toBeUndefined();

      // The brew goes on after all.
      brew.weigh(1300, [5, 6]);
      expect(recorder.lastAmount()).toBe(6);
    });

    it('is none without a weight, right after a second and once it is cleared', () => {
      expect(recorder.lastAmount()).toBeUndefined();
      brew.weigh(900, [1, 2]);
      expect(recorder.lastAmount()).toBeUndefined();

      brew.weigh(1100, [3]);
      brew.throwAway();
      expect(recorder.lastAmount()).toBeUndefined();
      brew.weigh(0, [0, 1]);
      expect(recorder.lastAmount()).toBe(1);
    });
  });

  describe('a flow that the machine measured', () => {
    it('replaces the one of the last weight: stored, drawn and in the flow of the second', () => {
      for (const ms of [0, 100, 200]) {
        brew.weigh(ms, [ms / 100]);
        recorder.overrideFlow(2.5);
      }
      brew.weigh(1000, [4]);

      expect(flows().slice(0, 3)).toEqual([2.5, 2.5, 2.5]);
      expect([...brew.chart.view('realtimeFlow').y.slice(0, 3)]).toEqual([
        2.5, 2.5, 2.5,
      ]);
      expect(rounded(recorder.flow.waterFlow[0].value)).toBe(2.5);
    });

    it('changes nothing before there is a weight', () => {
      recorder.overrideFlow(2.5);
      expect(recorder.flow).toEqual(new BrewFlow());
      expect(brew.chart.seriesIds()).toEqual([]);
    });
  });

  describe('a second cell', () => {
    it('has series of its own, with a flow over as many readings as the first cell has in a second', () => {
      for (let ms = 0; ms < 2000; ms += 100) {
        brew.weigh(ms, [ms / 100]);
        const recorded = recorder.secondWeight(steady(ms / 200 + 0.04));
        expect(recorded).toBe(rounded(ms / 200));
      }

      const { weightSecond, realtimeFlowSecond, waterFlow } = recorder.flow;
      expect(weightSecond[7]).toEqual({
        timestamp: '08:00:00.700',
        // The weight of the first cell has counted on already.
        brew_time: '0.8',
        actual_weight: 3.5,
        old_weight: 3.5,
        actual_smoothed_weight: 3.5,
        old_smoothed_weight: 3.5,
        not_mutated_weight: 3.5,
      } as BrewFlow['weightSecond'][number]);
      const { flow_value, ...flow } = realtimeFlowSecond[15];
      expect(rounded(flow_value)).toBe(5);
      expect(flow).toEqual({
        brew_time: '1.6',
        timestamp: '08:00:01.500',
        smoothed_weight: 7.5,
        timestampdelta: 900,
      });
      expect(waterFlow.length).withContext('of the first cell').toBe(10);
      expect(drawnFrom(brew.chart)).toEqual(drawnOf(recorder.flow));
    });

    it('neither ends a second nor counts for the filter', () => {
      brew.weigh(0, [1]);
      brew.at(1000);
      recorder.secondWeight(steady(2));
      expect(recorder.accepted.length).toBe(1);
      expect(recorder.flow.waterFlow).toEqual([]);
      expect(recorder.flow.weightSecond[0].brew_time).toBe('0.1');
    });

    it('is dated by the clock when it reports before anything else', () => {
      recorder.secondWeight(steady(1));
      expect(recorder.flow.weightSecond[0].brew_time).toBe('0.0');
    });
  });

  describe('a weight that the user ignores', () => {
    const before: ScaleReading = {
      actual: 12,
      old: 11.5,
      smoothed: 11,
      oldSmoothed: 10.5,
      notMutatedWeight: 12.1,
    };
    const sent = steady(80);

    it('is the last one again, beside what the scale really sent', () => {
      recorder.weight(before, POUR_OVER);
      expect(recorder.heldSecondWeight(sent)).toBeUndefined();
      recorder.secondWeight({ ...before, actual: 7 });

      const again = { ...before, notMutatedWeight: 80 };
      expect(recorder.heldWeight(sent)).toEqual(again);
      expect(recorder.heldSecondWeight(sent)).toEqual({ ...again, actual: 7 });
    });

    it('is recorded only once it is handed in like any other', () => {
      recorder.weight(before, POUR_OVER);
      const held = recorder.heldWeight(sent);
      expect(recorder.flow.weight.length).toBe(1);

      recorder.weight(held, POUR_OVER);
      expect(
        recorder.flow.weight.map(({ actual_weight, not_mutated_weight }) => [
          actual_weight,
          not_mutated_weight,
        ]),
      ).toEqual([
        [12, 12.1],
        [12, 80],
      ]);
    });

    it('is none before there was one, nor once it is cleared', () => {
      expect(recorder.heldWeight(sent)).toBeUndefined();

      recorder.weight(before, POUR_OVER);
      recorder.secondWeight(before);
      brew.throwAway();
      expect(recorder.heldWeight(sent)).toBeUndefined();
      expect(recorder.heldSecondWeight(sent)).toBeUndefined();
    });
  });

  it('says for how long there was no weight, and counts no pause', () => {
    brew.at(4000);
    expect(recorder.quietMs).withContext('before the first one').toBe(0);
    brew.weigh(5000, [1, 1.5]);
    expect(recorder.quietMs).toBe(0);
    brew.at(8100);
    expect(recorder.quietMs).toBe(3000);

    recorder.openPause(8);
    brew.pauseFor(20_000);
    recorder.closePause();
    brew.at(9100);
    expect(recorder.quietMs).toBe(4000);
    brew.throwAway();
    expect(recorder.quietMs).toBe(0);
  });

  describe('the time between two weights', () => {
    // Anywhere in a second: after its first weight, between two and at its end.
    for (const ms of [2000, 2500, 2900, 2950]) {
      it(`leaves out a pause after ${ms} ms`, () => {
        const pour = (from: number, to: number) => {
          for (let at = from; at < to; at += 100) {
            brew.weigh(at, [at / 500]);
          }
        };
        pour(0, ms);
        brew.at(ms);
        recorder.openPause(2);
        brew.pauseFor(10_000);
        recorder.closePause();
        pour(ms, ms + 2000);
        expect(new Set(flows().slice(10))).toEqual(new Set([2]));
      });
    }

    it('makes a flow also where the brew began without a device and the scale came later', () => {
      brew.weigh(2000, [0, 1, 2]);
      expect(flows()).toEqual([0, 10, 10]);
    });

    for (const perSecond of [1, 2, 3]) {
      it(`makes the flow of the last second with ${perSecond} a second as well`, () => {
        // 2 g/s for ten seconds, and then nothing.
        for (let i = 0; i < 15 * perSecond; i++) {
          const ms = Math.round((i * 1000) / perSecond);
          brew.weigh(ms, [Math.min(ms, 10_000) / 500]);
        }
        expect(flows()[10 * perSecond]).toBe(2);
        expect(flows().at(-1)).toBe(0);
      });
    }

    it('makes the same flow across midnight', () => {
      use(new Date(2026, 0, 15, 23, 59, 58));
      brew.pour(0, 4, 0.2);
      expect(flows().slice(10)).toEqual(Array(30).fill(2));
    });
  });

  describe('the average flow', () => {
    it('is that of the stored graph all along the brew', () => {
      expect(recorder.averageFlow()).toBe(0);
      let grams = 0;
      for (let second = 0; second < 30; second++) {
        // It is poured every other second.
        const step = second % 2 ? 0.37 : 0;
        brew.weigh(
          second * 1000,
          Array.from({ length: 10 }, () => (grams += step)),
        );
        expect(recorder.averageFlow()).toBe(
          averageScaleFlow(recorder.flow.waterFlow),
        );
      }
      expect(recorder.averageFlow()).toBeGreaterThan(1);
    });

    it('is 0 where nothing flowed, whatever flowed back', () => {
      const flow = new BrewFlow();
      const file = [{ value: 0 }, { value: 0 }, { value: -1 }];
      flow.waterFlow = file as BrewFlow['waterFlow'];
      recorder.load(flow);
      expect(recorder.averageFlow()).toBe(0);
    });

    it('goes on from a graph that is loaded, whatever its file holds', () => {
      const flow = new BrewFlow();
      const file = [{ value: 2 }, null, { value: '7' }, {}, { value: 4 }];
      flow.waterFlow = file as BrewFlow['waterFlow'];
      recorder.load(flow);
      expect(recorder.averageFlow()).toBe(3);

      brew.pour(0, 2, 0.5);
      expect(recorder.averageFlow()).toBe(averageScaleFlow(flow.waterFlow));
      expect(recorder.averageFlow()).toBeGreaterThan(3);
    });
  });
});
