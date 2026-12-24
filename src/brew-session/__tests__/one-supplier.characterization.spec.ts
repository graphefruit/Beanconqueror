import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { BleThermometer } from './ble-sensors';
import { inNumbers } from './brew-in-numbers';
import { BrewSessionDriver, ENDS_WHEN_DRY } from './brew-session-driver';
import {
  aMeticulous,
  METICULOUS_SHOT_IN_NUMBERS,
  SanremoStub,
} from './machine-stubs';
import { Move2Stub } from './move2-stub';
import { RecordedPressure, RecordedScale, SET_BACK } from './recorded-devices';
import espresso from './recordings/espresso.json';
import { useBrewSession } from './use-brew-session';
import { XeniaStub } from './xenia-stub';

const { ESPRESSO, POUR_OVER } = PREPARATION_STYLE_TYPE;

/** What the sensor shows, and no machine here ever does. */
const BAR = 5.2;
const ENDS_BY_PRESSURE = {
  pressure_threshold_stop_shot_active: true,
  pressure_threshold_stop_shot_bar: 1.5,
};

/**
 * Each value of a brew comes from one device, from its start to its reset. Which
 * one that is where a sensor stands beside a machine is in
 * sensors-beside-machine.characterization.spec.ts.
 */
describe('The devices of a brew', () => {
  let driver: BrewSessionDriver;
  const {
    expectUnseen,
    openEspresso,
    startEspresso,
    openPourOver,
    phase,
    commands,
    pressures,
    temperatures,
  } = useBrewSession((own) => (driver = own));

  let sensor: RecordedPressure;

  beforeEach(() => {
    sensor = new RecordedPressure();
    sensor.put(BAR);
  });

  const weights = () =>
    driver.result().flow.weight.map(({ actual_weight }) => actual_weight);
  /** The pressures recorded within so many milliseconds from now on. */
  const pressuresWithin = async (ms: number) => {
    const { length } = pressures();
    await driver.wait(ms);
    return pressures().slice(length);
  };

  describe('with a scale beside a Meticulous, which weighs the coffee itself,', () => {
    it('leave every number of the brew to the machine, whatever is put on the scale', async () => {
      const scale = new RecordedScale();
      await startEspresso({ machine: aMeticulous(), scale });
      for (const grams of [0, 12, 250, 3, 0, 80]) {
        scale.put({ brew: grams });
        await driver.wait(6000);
      }

      const { brew, flow, live } = driver.result();
      expect(phase()).toBe('done');
      expect(inNumbers(flow)).toEqual(METICULOUS_SHOT_IN_NUMBERS);
      expect(brew.brew_time).toBe(30);
      expect(brew.brew_beverage_quantity).toBe(36);
      expect(brew.coffee_first_drip_time).toBe(8);
      expect(live.weight).toBe(36);
      expect(scale.commands).toEqual([]);
    });

    it('say aloud what is on the scale only before the brew, when beans are weighed', async () => {
      const scale = new RecordedScale();
      await openEspresso({
        machine: aMeticulous(),
        scale,
        settings: {
          text_to_speech_active: true,
          text_to_speech_weight: true,
          text_to_speech_brew_time: false,
          text_to_speech_brew_start_end: false,
          text_to_speech_interval_rate: 1000,
        },
      });
      scale.put({ brew: 18 });
      await driver.wait(2000);
      const { spoken } = driver.result();
      expect(spoken.at(-1)).toBe('18');

      await driver.press('start');
      scale.put({ brew: 250 });
      await driver.wait(5000);
      expect(driver.result().spoken).toEqual(spoken);
    });

    it('say no weight of the scale either when a double tap stops the brew', async () => {
      const scale = new RecordedScale();
      await startEspresso({
        machine: aMeticulous(),
        scale,
        voiceOver: true,
        settings: { bluetooth_scale_maximize_on_start_timer: false },
      });
      scale.put({ brew: 250 });
      await driver.wait(5000);
      await driver.magicTap();
      expect(driver.result().spoken).toEqual(['Stopped at 0:05']);
    });

    it('go on without a word when the scale comes back silent, and keep the last weight', async () => {
      let scale = new RecordedScale();
      const hint = 'DEVICE_SILENCE_HINT.SCALE';
      await startEspresso({ machine: aMeticulous(), scale });
      const comeBackSilent = async () => {
        await driver.disconnectScale();
        scale = scale.connectedAgain();
        scale.silent = true;
        await driver.connectScale(scale);
      };
      await driver.wait(9000);
      await comeBackSilent();
      await driver.wait(6000);
      expect(phase()).toBe('running');
      expect(driver.shows(hint)).toBeFalse();
      expect(driver.result().said).not.toContain(hint);

      await driver.wait(12_000);
      await comeBackSilent();
      await driver.wait(8000);
      expect(phase()).toBe('done');
      expect(driver.result().live.weight).toBe(36);
    });

    it('have a flow in each second in which its coffee runs, and none while that stops in between', async () => {
      await startEspresso({ machine: aMeticulous() });
      await driver.wait(35_000);
      const flowIn = new Map(
        driver
          .result()
          .flow.waterFlow.map(({ brew_time, value }) => [
            Number(brew_time),
            value > 0,
          ]),
      );
      const seconds = [...flowIn.keys()].filter((second) => flowIn.get(second));
      expect([seconds.slice(0, 10), seconds.slice(10)]).toEqual([
        [8, 9, 10, 11, 12, 13, 14, 15, 16, 17],
        [22, 23, 24, 25, 26, 27, 28],
      ]);
    });

    it('take nothing for coffee that stands on the second cell of a scale', async () => {
      const scale = new RecordedScale('scale', { twoCells: true });
      await openPourOver({ machine: aMeticulous(), scale });
      await driver.press('start');
      scale.put({ brew: 200, secondCell: 160 });
      await driver.wait(20_000);

      const { brew, flow } = driver.result();
      expect(brew.brew_quantity).toBeLessThan(30);
      expect(brew.brew_beverage_quantity).toBe(0);
      expect([flow.weightSecond, flow.realtimeFlowSecond]).toEqual([[], []]);
    });
  });

  describe('beside a sensor that hangs loose at 0 bar', () => {
    for (const [name, make] of [
      ['a Sanremo YOU', () => new SanremoStub()],
      ['a Xenia', () => new XeniaStub()],
      ['a Move 2', () => new Move2Stub()],
    ] as const) {
      it(`go on with the shot of ${name}, though the fall of the pressure may end it`, async () => {
        sensor.put(0);
        await startEspresso({
          machine: make(),
          scale: undefined,
          pressure: sensor,
          settings: ENDS_BY_PRESSURE,
        });
        const told = commands();
        await driver.wait(20_000);
        expect([phase(), commands()]).toEqual(['running', told]);
      });
    }
  });

  describe('that fail in the middle of it leave a gap', () => {
    it('which no sensor fills for a Sanremo YOU', async () => {
      const machine = new SanremoStub();
      await startEspresso({ machine, scale: undefined, pressure: sensor });
      await driver.wait(5000);
      expect(pressures().at(-1)).toBe(9);

      machine.dropSocket();
      await driver.wait(1000);
      expect(await pressuresWithin(3000)).toEqual([]);

      machine.takeSockets();
      await driver.wait(5000);
      expect(new Set(await pressuresWithin(1000))).toEqual(new Set([9]));
    });

    it('which no scale fills for a Meticulous', async () => {
      const machine = aMeticulous();
      const scale = new RecordedScale();
      await startEspresso({ machine, scale });
      scale.put({ brew: 250 });
      await driver.wait(12_000);
      const { length } = weights();
      machine.loseConnection();
      await driver.wait(4000);
      // Half a second of its last report still counts.
      expect(weights().length).toBeLessThan(length + 6);
      expect(weights()).not.toContain(250);
    });
  });

  describe('that come in the middle of it', () => {
    it('count for what nobody has measured so far', async () => {
      await startEspresso({ scale: undefined });
      await driver.wait(3000);
      const scale = new RecordedScale();
      await driver.connectScale(scale);
      scale.put({ brew: 12 });
      await driver.wait(1000);
      expect(new Set(weights())).toEqual(new Set([12]));
    });

    it('leave a gap as well when they fail again, also a thermometer in place of the first value of a Move 2', async () => {
      const thermometer = new BleThermometer();
      thermometer.put(60);
      thermometer.switchOff();
      await openEspresso({
        machine: new Move2Stub(),
        scale: undefined,
        devices: { thermometer },
      });
      await driver.press('start');
      await driver.wait(2000);
      expect(temperatures().length).toBeGreaterThan(8);
      expect(temperatures()).not.toContain(60);

      thermometer.switchOn();
      await driver.wait(3000);
      expect(temperatures().at(-1)).toBe(60);

      thermometer.switchOff();
      await driver.wait(1000);
      const { length } = temperatures();
      await driver.wait(3000);
      expect(temperatures().length).toBe(length);
      thermometer.switchOn();
      await driver.wait(6000);
      expect(temperatures().at(-1)).toBe(60);
    });

    it('count for nothing where they are a machine', async () => {
      expectUnseen([jasmine.stringContaining('Stop not sent')]);
      const machine = new SanremoStub();
      await openEspresso({
        scale: undefined,
        pressure: sensor,
        otherMethod: { machine },
      });
      await driver.press('start');
      await driver.changeMethod();
      machine.pressProgram(1);
      await driver.wait(3000);
      await driver.press('finish');
      await driver.press('resume');
      machine.pressProgram(1);
      await driver.wait(3000);

      const { flow } = driver.result();
      expect(new Set(pressures())).toEqual(new Set([BAR]));
      expect([flow.temperatureFlow, flow.waterDispensed]).toEqual([[], []]);
    });

    it('count for nothing either in the place of the machine it began with', async () => {
      const other = new SanremoStub();
      await openEspresso({
        machine: new XeniaStub(),
        scale: undefined,
        otherMethod: { machine: other },
      });
      other.install();
      await driver.press('start');
      await driver.wait(3000);
      expect(pressures().length).toBeGreaterThan(0);

      await driver.changeMethod();
      await driver.press('finish');
      await driver.press('resume');
      other.pressProgram(1);
      expect(await pressuresWithin(3000)).toEqual([]);
      expect(driver.result().flow.waterDispensed).toEqual([]);
    });
  });

  describe('for which another method is chosen in the middle of it', () => {
    /** Opens a brew of a style with the sensor alone, and a method of another style beside it. */
    const open = (style: PREPARATION_STYLE_TYPE, chosen = ESPRESSO) =>
      driver.open({
        mode: 'form',
        style,
        pressure: sensor,
        otherMethod: { style: chosen },
        settings: ENDS_BY_PRESSURE,
      });

    it('go on as those of an espresso, which the fall of its pressure ends', async () => {
      await open(ESPRESSO, POUR_OVER);
      await driver.press('start');
      sensor.put(9);
      await driver.wait(5000);
      await driver.changeMethod();
      expect(new Set(await pressuresWithin(6000))).toEqual(new Set([9]));

      sensor.put(0);
      await driver.wait(1000);
      expect(phase()).toBe('done');
    });

    for (const [kind, style, chosen, water, beverage] of [
      ['the beverage of an espresso', ESPRESSO, POUR_OVER, 0, 30],
      ['the water of a filter brew', POUR_OVER, ESPRESSO, 30, 0],
    ] as const) {
      it(`go on to weigh ${kind}`, async () => {
        const scale = new RecordedScale();
        await driver.open({
          mode: 'form',
          style,
          scale,
          otherMethod: { style: chosen },
        });
        await driver.press('start');
        scale.put({ brew: 20 });
        await driver.wait(2000);
        await driver.changeMethod();
        scale.put({ brew: 30 });
        await driver.wait(2000);
        await driver.press('finish');
        const { brew } = driver.result();
        expect(brew.brew_quantity).toBe(water);
        expect(brew.brew_beverage_quantity).toBe(beverage);
      });
    }

    it('go on as those of a filter brew, which has no pressure', async () => {
      await open(POUR_OVER);
      await driver.press('start');
      await driver.changeMethod();
      await driver.wait(2000);
      expect(pressures()).toEqual([]);

      await driver.press('finish');
      await driver.press('reset');
      await driver.press('start');
      await driver.wait(1000);
      expect(new Set(pressures()))
        .withContext('once the next one begins')
        .toEqual(new Set([BAR]));
    });
  });

  describe('whose machine is out of reach as it begins', () => {
    beforeEach(() => {
      expectUnseen([jasmine.stringContaining('could not connect')]);
    });

    it('measure in its place, also once it answers, and leave the rest to it', async () => {
      const machine = new SanremoStub();
      await openEspresso({ machine, scale: undefined, pressure: sensor });
      machine.dropSocket();
      await driver.press('start');
      expect(new Set(await pressuresWithin(3000))).toEqual(new Set([BAR]));

      machine.takeSockets();
      await driver.wait(6000);
      machine.pressProgram(1);
      expect(new Set(await pressuresWithin(3000))).toEqual(new Set([BAR]));
      expect(driver.result().flow.waterDispensed.length).toBeGreaterThan(10);
    });

    it('weigh in the place of a Meticulous, and end the brew once nothing flows any more', async () => {
      const machine = aMeticulous({ chosen: false });
      const scale = new RecordedScale();
      await openEspresso({
        machine,
        scale,
        settings: {
          ...ENDS_WHEN_DRY,
          bluetooth_scale_tare_on_start_timer: true,
        },
      });
      scale.put({ vessel: 80 });
      await driver.wait(300);
      expect(scale.commands).toEqual([]);
      machine.goAway();
      await driver.press('waitForMachine');
      await driver.wait(1000);
      expect(scale.commands).toEqual(['TARE', 'START']);
      await driver.play(espresso);

      const { brew } = driver.result();
      expect(phase()).toBe('done');
      expect(brew.brew_beverage_quantity).toBeGreaterThan(18);
      expect(weights().length).toBeGreaterThan(200);
      expect(scale.commands).toEqual(['TARE', 'START', 'STOP']);

      // The machine weighs the next one again, but the time of this one stands there.
      await driver.press('reset');
      expect(scale.commands.slice(3)).toEqual(SET_BACK);
    });
  });
});
