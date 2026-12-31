import { computed } from '@angular/core';

import { BrewFlow } from '../../classes/brew/brewFlow';
import { ScaleType } from '../../classes/devices/types';
import { advance, useFakeClock } from '../../test-utils/fake-clock';
import { FlowRecorder } from '../flow-recorder';
import { predictStop } from '../rules/weight-stop';
import {
  drawnFrom,
  drawnOf,
  POUR_OVER,
  RecorderByHand,
  steady,
} from './recorder-by-hand';

/** What it makes of the weights of a brew is in flow-recorder-weights.spec.ts. */
describe('FlowRecorder', () => {
  let brew: RecorderByHand;
  let recorder: FlowRecorder;

  beforeEach(() => {
    brew = new RecorderByHand();
    recorder = brew.recorder;
  });

  const always = (value: number) => ({ actual: value, old: value });
  const times = (series: readonly { brew_time: string }[]) =>
    series.map(({ brew_time }) => brew_time);

  describe('with a pressure or a temperature', () => {
    it('stores two decimals beside those of the value before, and has them drawn', () => {
      brew.at(2500);
      const pressure = recorder.pressure({ actual: 8.456, old: 8.444 }, false);
      const temperature = recorder.temperature(
        { actual: 93.126, old: 92.994 },
        false,
      );

      expect([pressure, temperature]).toEqual([8.46, 93.13]);
      const at = { timestamp: '08:00:02.500', brew_time: '2.0' };
      expect(recorder.flow.pressureFlow).toEqual([
        { ...at, actual_pressure: 8.46, old_pressure: 8.44 },
      ]);
      expect(recorder.flow.temperatureFlow).toEqual([
        { ...at, actual_temperature: 93.13, old_temperature: 92.99 },
      ]);
      expect(drawnFrom(brew.chart)).toEqual(drawnOf(recorder.flow));
    });

    it('takes one that a device leaves out as 0', () => {
      expect(recorder.pressure(always(undefined), false)).toBe(0);
      expect(recorder.flow.pressureFlow[0].old_pressure).toBe(0);
    });

    it('moves the second on where there is no scale; what does it still counts to the second before', () => {
      for (const ms of [800, 900, 1000, 1100, 1200, 2000, 2100]) {
        brew.at(ms);
        recorder.pressure(always(9), true);
      }
      recorder.temperature(always(93), true);
      recorder.pressure(always(9), true);

      expect(times(recorder.flow.pressureFlow)).toEqual([
        ...['0.0', '0.1', '0.2'],
        ...['1.1', '1.2', '1.3'],
        ...['2.1', '2.3'],
      ]);
      expect(times(recorder.flow.temperatureFlow)).toEqual(['2.2']);
    });

    it('stays with the last weight where there is a scale, which ends the second', () => {
      brew.weigh(800, [1, 2]);
      for (const ms of [950, 1000, 1500]) {
        brew.at(ms);
        recorder.pressure(always(9), false);
        recorder.temperature(always(93), false);
      }
      expect(times(recorder.flow.pressureFlow)).toEqual(Array(3).fill('0.2'));
      expect(times(recorder.flow.temperatureFlow)).toEqual(
        Array(3).fill('0.2'),
      );

      brew.weigh(1600, [3]);
      expect(times(recorder.flow.waterFlow)).toEqual(['0', '0']);
    });

    it('goes by the clock once the scale has been silent for a second, until it reports again', () => {
      brew.weigh(800, [1, 2]);
      for (const ms of [1900, 2000, 3500]) {
        brew.at(ms);
        recorder.pressure(always(9), false);
        recorder.water(ms / 100, 2);
      }
      brew.weigh(3600, [3]);
      recorder.pressure(always(9), false);

      const { pressureFlow, waterDispensed, waterFlow } = recorder.flow;
      expect(times(pressureFlow)).toEqual(['0.2', '2.0', '3.0', '3.1']);
      expect(times(waterDispensed)).toEqual(['0.2', '2.0', '3.0']);
      expect(times(waterFlow)).withContext('second 0').toEqual(['0', '0']);
    });
  });

  describe('with the water of a machine', () => {
    it('stores the volume and the flow in two decimals beside the value itself, and has them drawn', () => {
      brew.at(2500);
      recorder.water(41.236, 1.999);

      const { waterDispensed, waterDispensedFlowSecond } = recorder.flow;
      const at = {
        timestamp: '08:00:02.500',
        brew_time: '2.0',
      };
      expect(waterDispensed).toEqual([{ ...at, actual: 41.24, old: 41.236 }]);
      expect(waterDispensedFlowSecond).toEqual([
        { ...at, actual: 2, old: 1.999 },
      ]);
      expect(drawnFrom(brew.chart)).toEqual(drawnOf(recorder.flow));
    });

    for (const [leads, where] of [
      [false, 'beside a scale'],
      [true, 'where the pressure moves the second on'],
    ] as const) {
      it(`dates it as the pressure it comes with, ${where}`, () => {
        for (const ms of [800, 900, 1000, 1100]) {
          if (leads) {
            brew.at(ms);
          } else {
            brew.weigh(ms, [ms / 100]);
          }
          recorder.pressure(always(9), leads);
          recorder.temperature(always(93), leads);
          recorder.water(ms / 100, 2);
        }
        const { pressureFlow, waterDispensed, waterDispensedFlowSecond } =
          recorder.flow;
        expect(times(waterDispensed)).toEqual(times(pressureFlow));
        expect(times(waterDispensedFlowSecond)).toEqual(times(pressureFlow));
      });
    }
  });

  it('keeps what a prediction of the stop follows from, with the time of the weight that comes next', () => {
    brew.weigh(0, [30, 31, 32]);
    brew.at(300);
    const { accepted, now } = recorder;
    const { sample } = predictStop(
      { weight: 33, unixTime: now },
      accepted,
      3,
      { grams: 36, lag: 0.9, ahead: true },
      10,
    );
    recorder.prediction(sample, ScaleType.LUNAR);
    brew.weigh(300, [33]);

    const { timestamp, brew_time } = recorder.flow.weight[3];
    expect(recorder.flow.brewbyweight).toEqual([
      { timestamp, brew_time, ...sample, scaleType: ScaleType.LUNAR },
    ]);
  });

  describe('with a pause', () => {
    const pauseFor = (ms: number, start: number) => {
      recorder.openPause(start);
      brew.pauseFor(ms);
      recorder.closePause();
    };

    it('keeps it with the graph and has it drawn once the clock runs again', () => {
      brew.weigh(0, [1]);
      recorder.openPause(39.999);
      expect(recorder.flow.pauses).toBeUndefined();

      brew.pauseFor(12_345);
      recorder.closePause();
      pauseFor(1000, 50);

      expect(recorder.flow.pauses).toEqual([
        { start: 39.999, duration: 12.345 },
        { start: 50, duration: 1 },
      ]);
      expect(drawnFrom(brew.chart)).toEqual(drawnOf(recorder.flow));
    });

    it('keeps none that was not opened, nor one twice', () => {
      recorder.closePause();
      expect(recorder.flow.pauses).toBeUndefined();

      pauseFor(1000, 3);
      recorder.closePause();
      expect(recorder.flow.pauses.length).toBe(1);
    });

    it('drops the kept and the open one of a brew without a device once it is cleared', () => {
      pauseFor(1000, 1);
      recorder.openPause(2);

      brew.throwAway();
      recorder.closePause();

      expect('pauses' in recorder.flow).toBeFalse();
      expect(brew.chart.pauses).toEqual([]);
    });
  });

  describe('with a graph that is loaded', () => {
    /** The graph of another brew. */
    const stored = () => {
      const other = new RecorderByHand();
      other.weigh(0, [0, 1, 2]);
      return other.recorder.flow;
    };

    it('has that one, and has it drawn when it is told to', () => {
      brew.weigh(0, [5]);
      const flow = stored();
      recorder.load(flow);
      expect(recorder.flow).toBe(flow);
      expect(brew.chart.length('weight')).toBe(1);

      recorder.redraw();
      expect(drawnFrom(brew.chart)).toEqual(drawnOf(flow));
    });

    it('goes on in it with a brew of its own', () => {
      recorder.load(stored());
      recorder.redraw();
      brew.weigh(300, [7]);
      expect(
        recorder.flow.weight.map(({ actual_weight }) => actual_weight),
      ).toEqual([0, 1, 2, 7]);
      expect(brew.chart.length('weight')).toBe(4);
      expect(recorder.accepted.length).toBe(1);
    });

    it('counts nothing on from the brew before', () => {
      brew.pour(0, 5, 0.2);
      brew.weigh(5000, [10, 10.2]);
      recorder.openPause(5);
      recorder.load(stored());
      expect(recorder.accepted).toEqual([]);
      expect(recorder.readingsPerSecond).toBe(0);
      expect(recorder.lastAmount()).toBeUndefined();

      recorder.closePause();
      const [first] = brew.weigh(20_000, [0, 1]);
      expect(first.isAmount).toBeFalse();
      const { pauses, waterFlow, realtimeFlow } = recorder.flow;
      expect([pauses, waterFlow]).toEqual([undefined, []]);
      expect(
        realtimeFlow.slice(3).map(({ timestampdelta }) => timestampdelta),
      ).toEqual([0, 100]);
    });

    it('goes on in one of an older file, which lacks what was added since', () => {
      const older = { weight: stored().weight } as BrewFlow;
      recorder.load(older);
      expect(recorder.averageFlow()).toBe(0);
      expect(Object.keys(older)).withContext('only shown').toEqual(['weight']);

      brew.weigh(900, [7, 8]);
      recorder.secondWeight(steady(1));
      recorder.pressure(always(9), false);
      recorder.temperature(always(93), false);
      recorder.water(40, 2);
      const { accepted, now } = recorder;
      const target = { grams: 36, lag: 0.9, ahead: true };
      const next = { weight: 9, unixTime: now };
      const { sample } = predictStop(next, accepted, 2, target, 10);
      recorder.prediction(sample, ScaleType.LUNAR);

      const lengths = Object.entries(recorder.flow).map(
        ([series, samples]) => [series, samples.length] as const,
      );
      expect(Object.fromEntries(lengths)).toEqual({
        weight: 5,
        realtimeFlow: 2,
        waterFlow: 1,
        weightSecond: 1,
        realtimeFlowSecond: 1,
        pressureFlow: 1,
        temperatureFlow: 1,
        waterDispensed: 1,
        waterDispensedFlowSecond: 1,
        brewbyweight: 1,
      });
    });
  });

  describe('with a brew after another', () => {
    /** A second and a half with everything there is to record, and a pause that is still open. */
    const record = () => {
      for (let ms = 0; ms < 1500; ms += 100) {
        brew.weigh(ms, [ms / 100]);
        recorder.secondWeight(steady(ms / 200));
        recorder.pressure(always(9), false);
        recorder.temperature(always(93), false);
        recorder.water(ms / 50, 2);
      }
      for (const start of [0.5, 1]) {
        recorder.closePause();
        recorder.openPause(start);
      }
      return { ...recorder.flow, average: recorder.averageFlow() };
    };
    const expectNothingRecorded = () => {
      expect(recorder.flow).toEqual(new BrewFlow());
      expect(recorder.averageFlow()).toBe(0);
      expect(recorder.accepted).toEqual([]);
      expect(recorder.readingsPerSecond).toBe(0);
    };

    it('starts anew once it is cleared', () => {
      const first = record();
      const drawn = drawnFrom(brew.chart);

      brew.throwAway();
      expectNothingRecorded();
      expect(brew.chart.seriesIds()).toEqual([]);
      recorder.closePause();
      expect(recorder.flow.pauses).toBeUndefined();

      expect(record()).toEqual(first);
      expect(drawnFrom(brew.chart)).toEqual(drawn);
    });

    it('counts nothing from before it was cleared, as when a machine was waited for', () => {
      // The cup is put on the scale in the wait.
      brew.weigh(0, [0, 200]);
      brew.at(5000);
      brew.throwAway();

      brew.weigh(5000, [0, 1, 2]);
      expect(
        recorder.flow.realtimeFlow.map(({ timestampdelta }) => timestampdelta),
      ).toEqual([0, 100, 200]);
    });

    it('leaves the graph of the brew before to whoever still has it', () => {
      record();
      const before = recorder.flow;
      const kept = structuredClone(before);
      brew.throwAway();
      record();
      expect(structuredClone(before)).toEqual(kept);
    });
  });

  describe('says whether it has data', () => {
    it('with a weight, a pressure or a temperature, until it is cleared', () => {
      for (const add of [
        () => recorder.weight(steady(0), POUR_OVER),
        () => recorder.pressure(always(0), true),
        () => recorder.temperature(always(20), true),
      ]) {
        expect(recorder.hasData()).toBeFalse();
        add();
        expect(recorder.hasData()).toBeTrue();
        brew.throwAway();
      }
    });

    it('not with water or a second cell alone', () => {
      recorder.water(1, 1);
      recorder.secondWeight(steady(1));
      expect(recorder.hasData()).toBeFalse();
    });

    it('of a graph that is loaded, also of an older file', () => {
      const { weight, pressureFlow } = new BrewFlow();
      recorder.load({ weight, pressureFlow } as BrewFlow);
      expect(recorder.hasData()).toBeFalse();

      recorder.pressure(always(9), true);
      const { flow } = recorder;
      brew.throwAway();
      recorder.load(flow);
      expect(recorder.hasData()).toBeTrue();
    });

    it('once in a brew, so that no reading renders a view', () => {
      const seen: boolean[] = [];
      const view = computed(() => seen.push(recorder.hasData()));
      view();
      for (let ms = 0; ms < 3000; ms += 100) {
        brew.weigh(ms, [ms / 100]);
        recorder.pressure(always(9), false);
        view();
      }
      expect(seen).toEqual([false, true]);
    });
  });

  describe('once its owner has let go of it', () => {
    useFakeClock();

    it('does nothing: no timer runs, it asks for no time and has nothing drawn', async () => {
      brew.pour(0, 2, 0.5);
      recorder.openPause(2);
      const flow = structuredClone(recorder.flow);
      const { version } = brew.chart;
      brew.timesAsked = 0;

      // The fake clock fails the test when a timer is left.
      await advance(60_000);

      expect(structuredClone(recorder.flow)).toEqual(flow);
      expect(brew.chart.version).toBe(version);
      expect(brew.timesAsked).toBe(0);
    });
  });
});
