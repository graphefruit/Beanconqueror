import { computed, signal } from '@angular/core';

import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import type { BrewReading } from '../brew-session';
import { LastReadings } from '../last-readings';
import { sourcesOf, type ConnectedForBrew } from '../rules/measure-sources';
import { NO_DEVICES } from './path-by-hand';
import { ESPRESSO, RecorderByHand, steady } from './recorder-by-hand';

const { SANREMO_YOU, METICULOUS } = PreparationDeviceType;

/** What whole brews tell, and when, is in brew-readings.characterization.spec.ts. */
describe('What is measured of a brew', () => {
  let brew: RecorderByHand;
  let connected: ReturnType<typeof signal<ConnectedForBrew>>;
  let scale: { weighs: boolean; grams: number };
  let isToCome: boolean;
  let last: LastReadings;
  let told: BrewReading[];

  beforeEach(() => {
    brew = new RecorderByHand();
    connected = signal(NO_DEVICES);
    scale = { weighs: false, grams: 0 };
    isToCome = false;
    last = new LastReadings({
      seconds: () => brew.seconds,
      sources: () => sourcesOf(connected()),
      shotIsToCome: () => isToCome,
      scale: { weighs: () => scale.weighs, weight: () => scale.grams },
      recorder: brew.recorder,
    });
    told = [];
    last.changes$.subscribe((reading) => told.push(reading));
  });

  /** These devices, and no others, are there now. */
  const connect = (devices: Partial<ConnectedForBrew>) =>
    connected.set({ ...NO_DEVICES, ...devices });
  /** The brew takes a weight, and the scale shows another one. */
  const weigh = (taken: number, shown = taken) => {
    brew.recorder.weight(steady(taken), ESPRESSO, shown);
    last.take('scale', { weight: shown });
  };

  it('is nothing but the time before a device has told something', () => {
    connect({ scale: true, pressureSensor: true });
    expect(last.latest()).toEqual({ seconds: 0 });
  });

  it('is told once for each reading of a device, with all that the others have told before', () => {
    connect({ pressureSensor: true, thermometer: true });
    brew.at(4200);
    last.take('pressureSensor', { pressure: 8.5 });
    last.take('thermometer', { temperature: 92.1 });
    last.take('pressureSensor', { pressure: 8.6 });

    expect(told).toEqual([
      { seconds: 4, pressure: 8.5 },
      { seconds: 4, pressure: 8.5, temperature: 92.1 },
      { seconds: 4, pressure: 8.6, temperature: 92.1 },
    ]);
    expect(last.latest()).toEqual(told.at(-1));
  });

  it('is told once also where a machine tells several values', () => {
    connect({ machine: SANREMO_YOU });
    last.take('machine', { pressure: 9, temperature: 93 });

    expect(told).toEqual([{ seconds: 0, pressure: 9, temperature: 93 }]);
  });

  it('is told once in each second in which nobody tells anything', () => {
    for (const ms of [10, 990, 1000, 1010, 1990, 2000]) {
      brew.at(ms);
      last.ticked();
    }

    expect(told.map(({ seconds }) => seconds)).toEqual([1, 2]);
  });

  it('is told no second a second time that a reading has told already', () => {
    connect({ machine: SANREMO_YOU });
    brew.at(1000);
    last.take('machine', { pressure: 9 });
    last.ticked();

    expect(told.length).toBe(1);
  });

  describe('by whoever weighs it', () => {
    it('has the flow with the last weight and that of all of them, to two decimals', () => {
      connect({ scale: true });
      brew.pour(0, 3, 0.1734);
      last.take('scale', { weight: 5 });

      const { flow, averageFlow } = last.latest();
      const recorded = brew.recorder.flow.realtimeFlow.at(-1).flow_value;
      expect(flow).toBe(Number(recorded.toFixed(2)));
      expect(flow).toBeGreaterThan(1);
      expect(averageFlow).toBe(Number(brew.recorder.averageFlow().toFixed(2)));
    });

    it('flows with 0 g/s before the first weight is recorded, also with the file of a first graph', () => {
      connect({ scale: true });
      last.take('scale', { weight: 18 });
      expect(last.latest()).toEqual({
        seconds: 0,
        weight: 18,
        flow: 0,
        averageFlow: 0,
      });

      delete brew.recorder.flow.realtimeFlow;
      last.take('scale', { weight: 18 });
      expect(last.latest().flow).toBe(0);
    });

    it('keeps the flow that its weight came with until there is another one', () => {
      connect({ scale: true });
      brew.pour(0, 2, 0.2);
      last.take('scale', { weight: 3.8 });
      const { flow } = last.latest();

      brew.weigh(2000, [3.8, 3.8, 3.8]);
      last.ticked();
      expect(last.latest().flow).withContext('nobody has told that').toBe(flow);
      last.take('scale', { weight: 3.8 });
      expect(last.latest().flow).toBeLessThan(flow);
    });

    it('is the weight of the machine where that weighs, whatever stands on the scale', () => {
      connect({ machine: METICULOUS, scale: true });
      Object.assign(scale, { weighs: true, grams: 18.04 });
      last.take('scale', { weight: 18 });
      expect(last.latest()).toEqual({ seconds: 0, onScale: 18 });

      last.take('machine', { weight: 21.37 });
      const { weight, onScale } = last.latest();
      expect({ weight, onScale }).toEqual({ weight: 21.37, onScale: 18 });
    });

    it('has the second cell of a scale beside the first one', () => {
      connect({ scale: true, twoWeights: true, espresso: false });
      brew.recorder.secondWeight(steady(0));
      brew.at(1000);
      brew.recorder.secondWeight(steady(4));
      last.take('scale', { secondWeight: 4 });

      expect(last.latest()).toEqual({
        seconds: 1,
        secondWeight: 4,
        secondFlow: 4,
      });
    });
  });

  describe('as the brew counts it', () => {
    beforeEach(() => connect({ scale: true }));

    it('is the last weight that the brew has taken', () => {
      weigh(12.1);
      weigh(12.4);
      expect(last.latest().counted).toBe(12.4);
    });

    it('stays while a weight is refused or ignored, as that of a lifted cup', () => {
      weigh(12.4);
      weigh(12.4, -84);

      const { weight, counted } = last.latest();
      expect({ weight, counted }).toEqual({ weight: -84, counted: 12.4 });
    });

    it('is nothing before the start, whatever stands on the scale', () => {
      last.take('scale', { weight: 250 });
      expect(last.latest().weight).toBe(250);
      expect('counted' in last.latest()).toBeFalse();
    });

    it('is nothing while the shot is still to come', () => {
      isToCome = true;
      weigh(84);
      expect('counted' in last.latest()).toBeFalse();

      isToCome = false;
      expect(last.latest().counted).toBe(84);
    });

    it('is nothing while nobody weighs, and goes on once somebody does again', () => {
      weigh(12.4);
      connect({});
      expect(last.latest()).toEqual({ seconds: 0 });

      connect({ scale: true });
      expect(last.latest().counted).toBe(12.4);
    });

    it('is that of the machine where that weighs', () => {
      connect({ machine: METICULOUS });
      brew.recorder.weight(steady(20.37), ESPRESSO);
      expect(last.latest().counted).toBe(20.4);
    });
  });

  it('lacks what a machine has told that answers no more, though it is connected', () => {
    connect({ machine: SANREMO_YOU });
    last.take('machine', { pressure: 9, temperature: 93 });
    last.lose('machine');
    expect(last.latest()).toEqual({ seconds: 0 });

    last.take('machine', { pressure: 8 });
    expect(last.latest()).toEqual({ seconds: 0, pressure: 8 });
  });

  describe('of a device that is gone', () => {
    beforeEach(() => {
      connect({ scale: true, pressureSensor: true });
      last.take('pressureSensor', { pressure: 8.5 });
      weigh(12.4);
    });

    it('is left out at once', () => {
      connect({ scale: true });
      const { pressure, weight } = last.latest();
      expect({ pressure, weight }).toEqual({
        pressure: undefined,
        weight: 12.4,
      });
    });

    for (const { when, notice } of [
      { when: 'the app has told so', notice: () => last.followDevices() },
      {
        when: 'a second has passed meanwhile',
        notice: () => {
          brew.at(1000);
          last.ticked();
        },
      },
    ]) {
      it(`is none any more when that is back, but only its next reading, once ${when}`, () => {
        connect({ scale: true });
        notice();
        connect({ scale: true, pressureSensor: true });
        expect(last.latest().pressure).toBeUndefined();

        last.take('pressureSensor', { pressure: 3 });
        expect(last.latest().pressure).toBe(3);
      });
    }
  });

  it('goes with its recording, but for what lies on the scale', () => {
    connect({ scale: true, pressureSensor: true });
    last.take('pressureSensor', { pressure: 8.5 });
    weigh(12.4);
    brew.recorder.clear();
    last.forget();

    expect(last.latest()).toEqual({ seconds: 0, weight: 12.4 });
  });

  it('is told to nobody any more once the brew is left', () => {
    let isOver = false;
    last.changes$.subscribe({ complete: () => (isOver = true) });
    last.dispose();
    last.take('scale', { weight: 5 });

    expect(told).toEqual([]);
    expect(isOver).toBeTrue();
  });

  it('is no signal: whoever has asked for it once is not told again', () => {
    connect({ machine: SANREMO_YOU });
    let asked = 0;
    const view = computed(() => {
      asked++;
      return last.latest().pressure;
    });
    view();
    connect({});
    last.take('machine', { pressure: 9 });
    view();

    expect(asked).toBe(1);
  });
});
