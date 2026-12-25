import { computed } from '@angular/core';

import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import type { BrewReading } from '../brew-session';
import type { ReadingPath } from '../reading-path';
import type { ConnectedForBrew } from '../rules/measure-sources';
import { PathByHand } from './path-by-hand';
import { ESPRESSO, steady, type RecorderByHand } from './recorder-by-hand';

const { SANREMO_YOU, METICULOUS } = PreparationDeviceType;

/** What whole brews tell, and when, is in brew-readings.characterization.spec.ts. */
describe('What is measured of a brew', () => {
  let hand: PathByHand;
  let brew: RecorderByHand;
  let path: ReadingPath;
  let told: BrewReading[];

  beforeEach(() => {
    hand = new PathByHand();
    ({ brew, path, told } = hand);
  });

  const connect = (devices: Partial<ConnectedForBrew>) => hand.connect(devices);
  const weigh = (taken: number, shown?: number) => hand.weigh(taken, shown);

  it('is nothing but the time before a device has told something', () => {
    connect({ scale: true, pressureSensor: true });
    expect(path.latest()).toEqual({ seconds: 0 });
  });

  it('is told once for each reading of a device, with all that the others have told before', () => {
    connect({ pressureSensor: true, thermometer: true });
    brew.at(4200);
    hand.press(8.5);
    hand.heat(92.1);
    hand.press(8.6);

    expect(told).toEqual([
      { seconds: 4, pressure: 8.5 },
      { seconds: 4, pressure: 8.5, temperature: 92.1 },
      { seconds: 4, pressure: 8.6, temperature: 92.1 },
    ]);
    expect(path.latest()).toEqual(told.at(-1));
  });

  it('is told once also where a machine tells several values', () => {
    connect({ machine: SANREMO_YOU });
    path.frame(SANREMO_YOU, { pressure: 9, temperature: 93 });

    expect(told).toEqual([{ seconds: 0, pressure: 9, temperature: 93 }]);
  });

  it('is told once in each second in which nobody tells anything', () => {
    for (const ms of [10, 990, 1000, 1010, 1990, 2000]) {
      brew.at(ms);
      path.ticked();
    }

    expect(told.map(({ seconds }) => seconds)).toEqual([1, 2]);
  });

  it('is told no second a second time that a reading has told already', () => {
    connect({ machine: SANREMO_YOU });
    brew.at(1000);
    path.frame(SANREMO_YOU, { pressure: 9 });
    path.ticked();

    expect(told.length).toBe(1);
  });

  describe('by a sensor or a machine', () => {
    it('is recorded to two decimals, as it is told then', () => {
      connect({ pressureSensor: true, thermometer: true });
      hand.press(8.567, 8.444);
      hand.heat(92.126, 92);

      const { pressureFlow, temperatureFlow } = brew.recorder.flow;
      expect(pressureFlow).toEqual([
        jasmine.objectContaining({ actual_pressure: 8.57, old_pressure: 8.44 }),
      ]);
      expect(temperatureFlow).toEqual([
        jasmine.objectContaining({
          actual_temperature: 92.13,
          old_temperature: 92,
        }),
      ]);
      expect(told.at(-1)).toEqual({
        seconds: 0,
        pressure: 8.57,
        temperature: 92.13,
      });
    });

    for (const { how, scale, times } of [
      {
        how: 'counts the seconds itself while no weight comes',
        scale: false,
        times: ['0.0', '0.1', '0.2', '1.1'],
      },
      {
        how: 'leaves it to the weights to count them where a scale weighs',
        scale: true,
        times: ['0.0', '0.0', '0.0', '0.0'],
      },
    ]) {
      it(how, () => {
        connect({ scale, pressureSensor: true });
        for (const ms of [100, 200, 1100, 1200]) {
          brew.at(ms);
          hand.press(9);
        }
        expect(
          brew.recorder.flow.pressureFlow.map(({ brew_time }) => brew_time),
        ).toEqual(times);
      });
    }

    it('can end the brew with a pressure, of which that hears before a view is told', () => {
      connect({ pressureSensor: true });
      let toldBefore: number;
      spyOn(hand.heard, 'push').and.callFake(() => (toldBefore = told.length));
      hand.press(0.3);

      expect(toldBefore).toBe(0);
      expect(told.length).toBe(1);
    });

    it('is all of a machine that the brew takes from it, and lacks what that does not send', () => {
      connect({ machine: SANREMO_YOU, pressureSensor: true });
      brew.at(3000);
      path.frame(SANREMO_YOU, {
        pressure: 9,
        water: { volume: 12.345, flow: 2 },
        weight: steady(5),
      });

      const { flow } = brew.recorder;
      expect(flow.pressureFlow.length).toBe(1);
      expect(flow.waterDispensed.map(({ actual }) => actual)).toEqual([12.35]);
      expect(flow.waterDispensedFlowSecond.length).toBe(1);
      expect(flow.temperatureFlow).toEqual([]);
      expect(told).toEqual([{ seconds: 3, pressure: 9 }]);
      expect(hand.heard).toEqual([['pressed', 9]]);
    });

    it('is nothing of a machine that a device beside it supplies', () => {
      connect({ machine: METICULOUS, thermometer: true });
      path.frame(METICULOUS, { pressure: 9, temperature: 93 });
      hand.heat(88);

      const { temperatureFlow } = brew.recorder.flow;
      expect(
        temperatureFlow.map(({ actual_temperature }) => actual_temperature),
      ).toEqual([88]);
    });

    it('is nothing of a machine that came to the brew after its start', () => {
      connect({ pressureSensor: true });
      path.frame(SANREMO_YOU, { pressure: 9, temperature: 93 });

      expect(told).toEqual([]);
      expect(brew.recorder.hasData()).toBeFalse();
    });
  });

  describe('by whoever weighs it', () => {
    it('has the flow with the last weight and that of all of them, to two decimals', () => {
      connect({ scale: true });
      brew.pour(0, 3, 0.1734);
      path.take('scale', { weight: 5 });

      const { flow, averageFlow } = path.latest();
      const last = brew.recorder.flow.realtimeFlow.at(-1).flow_value;
      expect(flow).toBe(Number(last.toFixed(2)));
      expect(flow).toBeGreaterThan(1);
      expect(averageFlow).toBe(Number(brew.recorder.averageFlow().toFixed(2)));
    });

    it('flows with 0 g/s before the first weight is recorded, also with the file of a first graph', () => {
      connect({ scale: true });
      path.take('scale', { weight: 18 });
      expect(path.latest()).toEqual({
        seconds: 0,
        weight: 18,
        flow: 0,
        averageFlow: 0,
      });

      delete brew.recorder.flow.realtimeFlow;
      path.take('scale', { weight: 18 });
      expect(path.latest().flow).toBe(0);
    });

    it('keeps the flow that its weight came with until there is another one', () => {
      connect({ scale: true });
      brew.pour(0, 2, 0.2);
      path.take('scale', { weight: 3.8 });
      const { flow } = path.latest();

      brew.weigh(2000, [3.8, 3.8, 3.8]);
      path.ticked();
      expect(path.latest().flow).withContext('nobody has told that').toBe(flow);
      path.take('scale', { weight: 3.8 });
      expect(path.latest().flow).toBeLessThan(flow);
    });

    it('is the weight of the machine where that weighs, whatever stands on the scale', () => {
      connect({ machine: METICULOUS, scale: true });
      Object.assign(hand.scale, { weighs: true, grams: 18.04 });
      path.take('scale', { weight: 18 });
      expect(path.latest()).toEqual({ seconds: 0, onScale: 18 });

      path.frame(METICULOUS, { weight: steady(21.37) });
      const { weight, onScale } = path.latest();
      expect({ weight, onScale }).toEqual({ weight: 21.37, onScale: 18 });
    });

    it('has the second cell of a scale beside the first one', () => {
      connect({ scale: true, twoWeights: true, espresso: false });
      brew.recorder.secondWeight(steady(0));
      brew.at(1000);
      brew.recorder.secondWeight(steady(4));
      path.take('scale', { secondWeight: 4 });

      expect(path.latest()).toEqual({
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
      expect(path.latest().counted).toBe(12.4);
    });

    it('stays while a weight is refused or ignored, as that of a lifted cup', () => {
      weigh(12.4);
      weigh(12.4, -84);

      const { weight, counted } = path.latest();
      expect({ weight, counted }).toEqual({ weight: -84, counted: 12.4 });
    });

    it('is nothing before the start, whatever stands on the scale', () => {
      path.take('scale', { weight: 250 });
      expect(path.latest().weight).toBe(250);
      expect('counted' in path.latest()).toBeFalse();
    });

    it('is nothing while the shot is still to come', () => {
      hand.isToCome = true;
      weigh(84);
      expect('counted' in path.latest()).toBeFalse();

      hand.isToCome = false;
      expect(path.latest().counted).toBe(84);
    });

    it('is nothing while nobody weighs, and goes on once somebody does again', () => {
      weigh(12.4);
      connect({});
      expect(path.latest()).toEqual({ seconds: 0 });

      connect({ scale: true });
      expect(path.latest().counted).toBe(12.4);
    });

    it('is that of the machine where that weighs', () => {
      connect({ machine: METICULOUS });
      brew.recorder.weight(steady(20.37), ESPRESSO);
      expect(path.latest().counted).toBe(20.4);
    });
  });

  it('lacks what a machine has told that answers no more, though it is connected', () => {
    connect({ machine: SANREMO_YOU });
    path.frame(SANREMO_YOU, { pressure: 9, temperature: 93 });
    path.lose('machine');
    expect(path.latest()).toEqual({ seconds: 0 });

    path.frame(SANREMO_YOU, { pressure: 8 });
    expect(path.latest()).toEqual({ seconds: 0, pressure: 8 });
  });

  describe('of a device that is gone', () => {
    beforeEach(() => {
      connect({ scale: true, pressureSensor: true });
      hand.press(8.5);
      weigh(12.4);
    });

    it('is left out at once', () => {
      connect({ scale: true });
      const { pressure, weight } = path.latest();
      expect({ pressure, weight }).toEqual({
        pressure: undefined,
        weight: 12.4,
      });
    });

    for (const { when, notice } of [
      { when: 'the app has told so', notice: () => path.followDevices() },
      {
        when: 'a second has passed meanwhile',
        notice: () => {
          brew.at(1000);
          path.ticked();
        },
      },
    ]) {
      it(`is none any more when that is back, but only its next reading, once ${when}`, () => {
        connect({ scale: true });
        notice();
        connect({ scale: true, pressureSensor: true });
        expect(path.latest().pressure).toBeUndefined();

        hand.press(3);
        expect(path.latest().pressure).toBe(3);
      });
    }
  });

  it('goes with its recording, but for what lies on the scale', () => {
    connect({ scale: true, pressureSensor: true });
    hand.press(8.5);
    weigh(12.4);
    brew.recorder.clear();
    path.forget();

    expect(path.latest()).toEqual({ seconds: 0, weight: 12.4 });
  });

  it('is told to nobody any more once the brew is left', () => {
    let isOver = false;
    path.changes$.subscribe({ complete: () => (isOver = true) });
    path.dispose();
    path.take('scale', { weight: 5 });

    expect(told).toEqual([]);
    expect(isOver).toBeTrue();
  });

  it('is no signal: whoever has asked for it once is not told again', () => {
    connect({ machine: SANREMO_YOU });
    let asked = 0;
    const view = computed(() => {
      asked++;
      return path.latest().pressure;
    });
    view();
    connect({});
    hand.press(9);
    view();

    expect(asked).toBe(1);
  });
});
