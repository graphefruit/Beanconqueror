import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import type { BrewReading } from '../brew-session';
import type { ReadingPath } from '../reading-path';
import type { ConnectedForBrew } from '../rules/measure-sources';
import { PathByHand } from './path-by-hand';
import { steady, type RecorderByHand } from './recorder-by-hand';

const { SANREMO_YOU, METICULOUS } = PreparationDeviceType;

/** What a view makes of all that is measured, is in last-readings.spec.ts. */
describe('A reading of a brew', () => {
  let hand: PathByHand;
  let brew: RecorderByHand;
  let path: ReadingPath;
  let told: BrewReading[];

  beforeEach(() => {
    hand = new PathByHand();
    ({ brew, path, told } = hand);
  });

  const connect = (devices: Partial<ConnectedForBrew>) => hand.connect(devices);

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

  describe('that can end the brew', () => {
    /** Eleven seconds of a shot, with 9 bar. */
    const brewOn = () => {
      for (let second = 0; second <= 11; second++) {
        brew.at(second * 1000);
        hand.press(9);
      }
    };
    const ends = () => hand.heardOf('ends').map(([cause]) => cause);

    beforeEach(() => {
      hand.settings.pressure_threshold_stop_shot_active = true;
      connect({ pressureSensor: true });
    });

    it('does so before a view is told of it', () => {
      brewOn();
      const { length } = told;
      let toldBefore: number;
      spyOn(hand.heard, 'push').and.callFake(() => (toldBefore = told.length));
      hand.press(0);

      expect(toldBefore).toBe(length);
      expect(told.length).toBe(length + 1);
    });

    for (const { when, begins } of [
      { when: 'the brew goes on', begins: () => path.resumed() },
      {
        when: 'its recording is thrown away',
        begins: () => {
          brew.at(0);
          brew.recorder.clear();
          path.forget();
        },
      },
    ]) {
      it(`does so only once it has begun anew after ${when}`, () => {
        brewOn();
        begins();
        hand.press(0);
        expect(ends()).toEqual([]);

        brewOn();
        hand.press(0);
        expect(ends()).toEqual(['pressureEnded']);
      });
    }

    it('is not needed once the machine is done, whose report ends the brew as well as a tick after it', () => {
      connect({ machine: SANREMO_YOU });
      path.ticked();
      expect(ends()).toEqual([]);

      hand.is.machineHasEnded = true;
      path.machineEnded();
      expect(ends()).toEqual(['machineEnded']);

      brew.at(1000);
      path.changes$.subscribe(({ seconds }) => hand.heard.push([seconds]));
      path.ticked();
      expect(hand.heard.slice(-2)).toEqual([['ends', 'machineEnded'], [1]]);
    });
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
    expect(hand.heard).toEqual([]);
  });

  it('is told with all others of its machine at once, until that goes or answers no more', () => {
    connect({ machine: SANREMO_YOU });
    path.frame(SANREMO_YOU, { pressure: 9, temperature: 93 });
    expect(told).toEqual([{ seconds: 0, pressure: 9, temperature: 93 }]);

    path.lose('machine');
    expect(path.latest()).toEqual({ seconds: 0 });

    path.frame(SANREMO_YOU, { pressure: 8, temperature: 92 });
    connect({});
    path.followDevices();
    connect({ machine: SANREMO_YOU });
    expect(path.latest()).toEqual({ seconds: 0 });
  });

  it('is an amount of the brew with each weight of a machine, whose own flow counts', () => {
    connect({ machine: METICULOUS, scale: true });
    brew.at(900);
    path.frame(METICULOUS, { weight: steady(1.26), flow: 1.5 });
    brew.at(1000);
    path.frame(METICULOUS, { weight: steady(1.46), flow: 2 });
    path.frame(METICULOUS, { weight: steady(1.66) });

    const { flow } = brew.recorder;
    expect(flow.weight.map(({ actual_weight }) => actual_weight)).toEqual([
      1.3, 1.5, 1.7,
    ]);
    expect(flow.realtimeFlow.map(({ flow_value }) => flow_value)).toEqual([
      1.5,
      2,
      jasmine.any(Number),
    ]);
    expect(hand.heardOf('amount')).toEqual([
      ['beverage', 1.26],
      ['beverage', 1.5],
      ['beverage', 1.46],
      ['beverage', 1.66],
    ]);
    expect(hand.heardOf('follow'))
      .withContext('it stops by itself')
      .toEqual([]);
    expect(told.at(-1).weight).toBe(1.66);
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
