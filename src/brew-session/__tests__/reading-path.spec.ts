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
    expect(hand.heardOf('weighed').length).toBe(3);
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
