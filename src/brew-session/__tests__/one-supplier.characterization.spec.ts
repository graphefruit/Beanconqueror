import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { itKnownWrong } from '../../test-utils/known-wrong';
import { BlePressureSensor, BleThermometer } from './ble-sensors';
import { inNumbers, least, pressed, weighed } from './brew-in-numbers';
import { BrewSessionDriver, ENDS_WHEN_DRY } from './brew-session-driver';
import { howMachineStands } from './how-machine-stands';
import {
  aMeticulous,
  MachineStub,
  METICULOUS_SHOT_IN_NUMBERS,
  MeticulousStub,
  SanremoStub,
  START_P1,
} from './machine-stubs';
import { Move2Stub } from './move2-stub';
import { RecordedPressure, RecordedScale, SET_BACK } from './recorded-devices';
import espresso from './recordings/espresso.json';
import { useBrewSession } from './use-brew-session';
import { XeniaStub } from './xenia-stub';

const { ESPRESSO, POUR_OVER } = PREPARATION_STYLE_TYPE;

/** What the sensor shows, and no machine here ever does. */
const BAR = 5.2;
/** What a scale with a cup is told that takes over at the start, which alone tares the cup. */
const TAKES_OVER = ['STOP', 'RESET', 'TARE', 'START'];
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
    test,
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
      expect(driver.result().spoken)
        .withContext('then the machine tells, which has no coffee yet')
        .toEqual([...spoken, '0']);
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

    test('have a flow in each second in which its coffee runs, and none while that stops in between', async () => {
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

    test('take nothing for coffee that stands on the second cell of a scale', async () => {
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
      test(`go on with the shot of ${name}, though the fall of the pressure may end it`, async () => {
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
    test('which no sensor fills for a Sanremo YOU', async () => {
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

    test('which no scale fills for a Meticulous', async () => {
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
    test('count for what nobody has measured so far', async () => {
      await startEspresso({ scale: undefined });
      await driver.wait(3000);
      const scale = new RecordedScale();
      await driver.connectScale(scale);
      scale.put({ brew: 12 });
      await driver.wait(1000);
      expect(new Set(weights())).toEqual(new Set([12]));
    });

    it('leave a gap as well when they fail again', async () => {
      const thermometer = new BleThermometer();
      thermometer.put(60);
      thermometer.switchOff();
      await openEspresso({ scale: undefined, devices: { thermometer } });
      await driver.press('start');
      await driver.wait(2000);
      expect(temperatures()).toEqual([]);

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

    it('never cover the temperature that a Move 2 has told as its shot began', async () => {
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
      thermometer.switchOn();
      await driver.wait(3000);
      expect(temperatures().length).toBeGreaterThan(8);
      expect(temperatures()).not.toContain(60);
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
        // Without a drip in the first second, only that of an espresso has one.
        expect(brew.coffee_first_drip_time > 0).toBe(style === ESPRESSO);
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

  describe('say of their machine', () => {
    const machineIs = () => howMachineStands(driver.sources());

    test('that it is missing where it has gone before the start, until it is back', async () => {
      const machine = new Move2Stub();
      await openEspresso({ machine });
      machine.goAway();
      await driver.wait(1000);
      await driver.press('start');
      await driver.wait(3000);
      expect(machineIs()).toBe('missing');

      machine.comeBack();
      await driver.wait(12_000);
      expect(pressures().length).toBeGreaterThan(0);
      expect(machineIs()).toBe('there');

      machine.goAway();
      await driver.wait(1000);
      expect(machineIs()).toBe('gone');
    });

    test('that it is missing where it cannot be reached as the brew begins, until it answers', async () => {
      expectUnseen([jasmine.stringContaining('could not connect')]);
      const machine = new SanremoStub();
      await openEspresso({ machine });
      machine.dropSocket();
      await driver.press('start');
      await driver.wait(3000);
      expect(machineIs()).toBe('missing');

      machine.takeSockets();
      await driver.wait(6000);
      expect(pressures().length).toBeGreaterThan(0);
      expect(machineIs()).toBe('there');
    });

    test('that it is away, but not missing, where it goes in the shot', async () => {
      const machine = new Move2Stub();
      await startEspresso({ machine });
      await driver.wait(3000);
      expect(machineIs()).toBe('there');

      machine.goAway();
      await driver.wait(3000);
      expect(machineIs()).toBe('gone');
    });
  });

  describe('that come into a brew which has begun without its machine', () => {
    /** The sensor connects two seconds after the start, and measures for five more. */
    const begin = async (machine: MachineStub, goes: () => void) => {
      const pressure = new BlePressureSensor();
      pressure.put(BAR);
      pressure.switchOff();
      await openEspresso({ machine, scale: undefined, devices: { pressure } });
      goes();
      await driver.wait(1000);
      await driver.press('start');
      await driver.wait(2000);
      pressure.switchOn();
      await driver.wait(5000);
    };

    it('measure in its place where it could not be reached with the start', async () => {
      expectUnseen([jasmine.stringContaining('could not connect')]);
      const machine = new SanremoStub();
      await begin(machine, () => machine.dropSocket());
      expect(new Set(pressures())).toEqual(new Set([BAR]));
    });

    itKnownWrong(
      'measure in its place as well where its connection was away before',
      'nothing is taken from them, though the sources say of the machine that it is missing',
      async () => {
        const machine = new Move2Stub();
        await begin(machine, () => machine.goAway());
        expect(new Set(pressures())).toEqual(new Set([BAR]));
      },
    );
  });

  describe('whose machine is out of reach as it begins', () => {
    beforeEach(() => {
      expectUnseen([jasmine.stringContaining('could not connect')]);
    });

    test('measure in its place, also once it answers, and leave the rest to it', async () => {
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

    test('end the brew with the fall of the pressure that a sensor measures in its place, as nobody reports the end', async () => {
      const machine = new SanremoStub();
      await openEspresso({
        machine,
        scale: undefined,
        pressure: sensor,
        settings: ENDS_BY_PRESSURE,
      });
      machine.dropSocket();
      await driver.press('start');
      sensor.put(9);
      await driver.wait(20_000);
      expect(phase()).toBe('running');
      sensor.put(0);
      await driver.wait(500);
      expect([phase(), driver.result().stoppedBy]).toEqual([
        'done',
        'pressureEnded',
      ]);
      expect(commands()).toEqual([START_P1]);
    });

    test('leave the end to it once it answers', async () => {
      const machine = new SanremoStub();
      await openEspresso({
        machine,
        scale: undefined,
        pressure: sensor,
        settings: ENDS_BY_PRESSURE,
      });
      machine.dropSocket();
      await driver.press('start');
      sensor.put(9);
      await driver.wait(1000);
      machine.takeSockets();
      await driver.wait(19_000);
      sensor.put(0);
      await driver.wait(2000);
      expect(phase()).toBe('running');

      machine.endShot();
      await driver.wait(1000);
      expect([phase(), driver.result().stoppedBy]).toEqual([
        'done',
        'machineEnded',
      ]);
    });

    test('do not set a sensor to zero in the place of a Sanremo YOU, which can brew by then', async () => {
      const offset = 0.6;
      const machine = new SanremoStub();
      sensor.put(offset);
      await openEspresso({ machine, scale: undefined, pressure: sensor });
      machine.dropSocket();
      await driver.press('start');
      await driver.wait(3000);
      expect(commands()).toEqual([START_P1]);
      expect(sensor.commands).toEqual(['DISABLE', 'ENABLE']);
      expect(new Set(pressures())).toEqual(new Set([offset]));
    });

    test('weigh in the place of a Meticulous, and end the brew once nothing flows any more', async () => {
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
      expect(scale.commands).toEqual(TAKES_OVER);
      await driver.play(espresso);

      const { brew } = driver.result();
      expect(phase()).toBe('done');
      expect(brew.brew_beverage_quantity).toBeGreaterThan(18);
      expect(weights().length).toBeGreaterThan(200);
      expect(scale.commands).toEqual([...TAKES_OVER, 'STOP']);

      // The machine weighs the next one again, but the time of this one stands there.
      await driver.press('reset');
      expect(scale.commands.slice(5)).toEqual(SET_BACK);
    });
  });

  describe('whose Meticulous loses its connection right before the start, which its driver does not notice', () => {
    let machine: MeticulousStub;
    let scale: RecordedScale;
    /** From the eighth second on, on top of the cup that stands there from before the tap. */
    const coffee = weighed(28, (second) => Math.max(0, second - 8) * 1.9);

    beforeEach(async () => {
      machine = aMeticulous();
      scale = new RecordedScale();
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
      machine.loseConnection();
      await driver.tap('start');
    });

    const expectWeighed = () => {
      const { brew, flow } = driver.result();
      expect(brew.brew_beverage_quantity).toBe(37.8);
      expect(brew.coffee_first_drip_time).toBe(8);
      expect(flow.weight[0].brew_time).toBe('0.0');
      expect(flow.weight.length).toBeGreaterThan(270);
      expect(least(weights())).toBe(0);
      expect(Math.max(...weights())).toBe(37.8);
      const flows = flow.realtimeFlow.map(({ flow_value }) => flow_value);
      expect(least(flows)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...flows)).toBeLessThan(2.5);
      // Neither tared nor started: it only stops with the brew that it has weighed.
      expect(scale.commands).toEqual(['STOP']);
    };

    it('take what the scale has weighed since then once it is found out', async () => {
      await driver.play(coffee, { to: 15_000 });
      expect(weights()).toEqual([]);
      expect(driver.sources().weight).toBe('machine');
      machine.goAway();
      await driver.wait(200);
      expect(driver.sources().weight).toBe('scale');
      expect(driver.result().live.weight).toBeCloseTo(13.1, 0);

      await driver.play(coffee, { from: 15_200 });
      await driver.press('finish');
      expectWeighed();
    });

    it('take it with "Done" where that is never found out', async () => {
      await driver.play(coffee);
      expect(weights()).toEqual([]);
      await driver.press('finish');
      expectWeighed();
    });

    it('hand it out with a shot that is thrown away before that is found out', async () => {
      await driver.play(coffee);
      driver.askAt('marked', 'reset');
      await driver.press('bloom');
      const thrown = driver.events().find(({ kind }) => kind === 'reset');
      const { shot } = thrown as Extract<typeof thrown, { kind: 'reset' }>;
      expect(shot.measured.beverage).toBe(37.8);
      expect(shot.flow.weight.length).toBeGreaterThan(270);
      expect(weights()).toEqual([]);
      expect(driver.sources().weight).toBe('machine');
    });

    it('take nothing with "Done" of a scale on which nothing has changed', async () => {
      await driver.wait(10_000);
      await driver.press('finish');
      expect(weights()).toEqual([]);
      expect(driver.result().brew.brew_beverage_quantity).toBe(0);
    });

    it('count from 0 g on once somebody tares the scale after that', async () => {
      await driver.play(coffee, { to: 10_000 });
      machine.goAway();
      await driver.wait(200);
      await driver.press('tare');
      await driver.wait(1000);
      expect(driver.result().live.weight).toBe(0);
    });

    it('leave all of it to the machine once that shows its shot after all', async () => {
      await driver.play(coffee, { to: 10_000 });
      machine.goAway();
      await driver.wait(200);
      expect(weights().length).toBeGreaterThan(90);
      machine.comeBack();
      await driver.wait(25_000);
      expect(phase()).toBe('done');
      expect(driver.sources().weight).toBe('machine');
      expect(driver.result().brew.brew_beverage_quantity).toBe(
        weights().at(-1),
      );
      expect(pressures().length).toBe(weights().length);
      expect(scale.commands).not.toContain('TARE');
    });
  });

  describe('begun by hand in the wait for a Meticulous, which is lost for a moment before it tells its shot,', () => {
    let machine: MeticulousStub;
    let scale: RecordedScale;

    beforeEach(async () => {
      machine = aMeticulous({ chosen: false });
      scale = new RecordedScale();
      await openEspresso({ machine, scale, settings: ENDS_WHEN_DRY });
      await driver.press('waitForMachine');
      await driver.wait(1000);
      await driver.press('timer');
      await driver.wait(1000);
    });

    const brewAfterLoss = async () => {
      machine.goAway();
      await driver.wait(2000);
      machine.comeBack();
      await driver.wait(4000);
      machine.brew();
      await driver.wait(35_000);
      return driver.result().brew;
    };
    const expectOfMachine = (brew: { brew_beverage_quantity: number }) => {
      expect(brew.brew_beverage_quantity).toBe(36);
      expect(weights().at(-1)).toBe(36);
      expect(driver.sources().weight).toBe('machine');
      expect(pressures().length).toBeGreaterThan(250);
    };

    it('leave the weight to it where nothing is on the scale', async () => {
      const brew = await brewAfterLoss();
      expectOfMachine(brew);
      expect(brew.coffee_first_drip_time).toBeGreaterThan(8);
      expect(weights().length).toBe(pressures().length);
    });

    it('give the weight back to it where the brew has taken nothing of what was put on the scale', async () => {
      scale.put({ vessel: 200 });
      await driver.wait(500);
      machine.goAway();
      await driver.wait(200);
      expect(driver.sources().weight).toBe('scale');
      expectOfMachine(await brewAfterLoss());
    });

    it('go on to weigh where coffee has come onto the scale, before the loss or after it', async () => {
      machine.goAway();
      await driver.wait(1000);
      expect(driver.sources().weight).toBe('machine');
      scale.put({ brew: 3 });
      await driver.wait(200);
      expect(driver.sources().weight).toBe('scale');
      const brew = await brewAfterLoss();
      expect(brew.brew_beverage_quantity).toBe(3);
      expect(new Set(weights())).toEqual(new Set([0, 3]));
      expect(driver.sources().weight).toBe('scale');
      expect(pressures().length).toBeGreaterThan(250);
    });
  });

  describe('whose Meticulous has lost its connection by the time it begins', () => {
    let machine: MeticulousStub;
    let scale: RecordedScale;

    beforeEach(() => (scale = new RecordedScale()));

    const TARES_AT_START = {
      ...ENDS_WHEN_DRY,
      bluetooth_scale_tare_on_start_timer: true,
    };

    /** Opens the form with a cup of 80 g on the scale. */
    const openForm = async (
      chosen: boolean,
      beside: Parameters<typeof openEspresso>[0] = {},
    ) => {
      machine = aMeticulous({ chosen });
      const settings = TARES_AT_START;
      // The scale is set back in that time, and once alone.
      const messageTakes = 20;
      await openEspresso({
        machine,
        scale,
        settings,
        messageTakes,
        ...beside,
      });
      scale.put({ vessel: 80 });
      await driver.wait(300);
    };
    /** The next look for the machine takes `ms`, and may be in vain. */
    const lose = ({ ms, inVain }: { ms: number; inVain: boolean }) => {
      machine.loseConnection();
      machine.stayAway();
      machine.connectsAfter = ms;
      if (inVain) {
        machine.goAway();
      }
    };
    const open = async (
      { chosen, ...lost }: { chosen: boolean } & Parameters<typeof lose>[0],
      beside?: Parameters<typeof openEspresso>[0],
    ) => {
      await openForm(chosen, beside);
      lose(lost);
    };

    for (const [start, chosen, firstDrip] of [
      ['start', true, 8],
      // As long as the app waits for the machine it looks for no drip.
      ['waitForMachine', false, 12],
    ] as const) {
      test(`weigh from the tap on where that is found out only twelve seconds later ("${start}")`, async () => {
        expectUnseen([jasmine.stringContaining('could not connect')]);
        await open({ chosen, ms: 12_000, inVain: true }, { pressure: sensor });
        await driver.press(start);
        await driver.play({
          ...weighed(28, (second) => Math.max(0, second - 8) * 1.9),
          ...pressed(28, () => BAR),
        });
        await driver.press('finish');

        const { brew, flow } = driver.result();
        expect(brew.brew_beverage_quantity).toBe(37.8);
        expect(brew.coffee_first_drip_time).toBe(firstDrip);
        expect(weights().length).toBe(280);
        expect(flow.weight[0].brew_time).toBe('0.0');
        expect(scale.commands).toEqual([...TAKES_OVER, 'STOP']);
        expect(pressures().length).toBeGreaterThan(270);
        expect(new Set(pressures())).toEqual(new Set([BAR]));
        expect(Number(flow.pressureFlow[0].brew_time)).toBeLessThan(1);
        // Nothing presses on it at the tap.
        expect(sensor.commands).toEqual(['DISABLE', 'ENABLE', 'ZERO']);
      });

      test(`leave every number to it all the same where it answers before its shot ("${start}")`, async () => {
        await open({ chosen, ms: 600, inVain: false }, { pressure: sensor });
        await driver.tap(start);
        await driver.wait(200);
        scale.put({ brew: 30 });
        if (!chosen) {
          await driver.wait(10_000);
          expect(weights()).withContext('before the shot').toEqual([]);
          machine.brew();
        }
        await driver.wait(35_000);

        const { brew, flow } = driver.result();
        expect(phase()).toBe('done');
        expect(inNumbers(flow)).toEqual(METICULOUS_SHOT_IN_NUMBERS);
        expect([brew.brew_time, brew.brew_beverage_quantity]).toEqual([30, 36]);
        // Until then both have measured.
        expect(scale.commands).toEqual([...TAKES_OVER, 'STOP']);
        expect(sensor.commands.at(-1)).toBe('DISABLE');
      });
    }

    describe('and that answers only while its shot runs, which the app has started,', () => {
      beforeEach(async () => {
        await open({ chosen: true, ms: 6000, inVain: false });
        await driver.press('start');
        await driver.wait(5000);
        expect(weights().length).toBeGreaterThan(45);
        await driver.wait(35_000);
        expect(phase()).toBe('done');
      });

      test('leave the weight to it', () => {
        expect(weights().at(-1)).toBe(36);
        expect(driver.result().brew.brew_beverage_quantity).toBe(36);
      });

      itKnownWrong(
        'keep the time of the shot from its begin on',
        'the brew begins with the first report, and what was recorded before that goes',
        () => expect(driver.result().brew.brew_time).toBeGreaterThanOrEqual(30),
      );
    });

    test('leave the cup on the scale to the user where the settings do not tare at the start', async () => {
      expectUnseen([jasmine.stringContaining('could not connect')]);
      await open(
        { chosen: true, ms: 20, inVain: true },
        { settings: { bluetooth_scale_tare_on_start_timer: false } },
      );
      await driver.press('start');
      await driver.wait(1000);
      expect(scale.commands).toEqual(['STOP', 'RESET', 'START']);
      expect(new Set(weights())).toEqual(new Set([80]));
    });

    /**
     * A brew with coffee from the fourteenth second on. What stands on the scale: at
     * the tap, three seconds later, and when it is found out that nobody answers.
     */
    const brewWithCup = async (
      ...[atTheTap, later, then]: [number, number, number]
    ) => {
      expectUnseen([jasmine.stringContaining('could not connect')]);
      await open({ chosen: false, ms: 12_000, inVain: true });
      scale.put({ vessel: atTheTap });
      await driver.press('waitForMachine');
      const coffee = weighed(34, (second) => Math.max(0, second - 14) * 1.9);
      await driver.play(coffee, { to: 3000 });
      scale.put({ vessel: later });
      await driver.play(coffee, { from: 3000, to: 11_000 });
      scale.put({ vessel: then });
      await driver.play(coffee, { from: 11_000, to: 13_000 });
      scale.put({ vessel: later });
      await driver.play(coffee, { from: 13_000 });
      await driver.press('finish');
      expect(driver.result().brew.brew_beverage_quantity).toBe(37.8);
    };

    test('weigh the coffee as well where the cup is put on the scale only after the tap', async () => {
      await brewWithCup(0, 80, 80);
      expect(scale.commands).toEqual([...TAKES_OVER, 'TARE', 'STOP']);
    });

    test('do not tare the scale while the cup is lifted from it', async () => {
      await brewWithCup(80, 80, 0);
      expect(scale.commands).toEqual([...TAKES_OVER, 'STOP']);
    });

    test('take the weight also from a scale that connects while it is looked for in vain', async () => {
      expectUnseen([jasmine.stringContaining('could not connect')]);
      await open(
        { chosen: true, ms: 5000, inVain: true },
        { scale: undefined, settings: {} },
      );
      await driver.press('start');
      await driver.wait(2000);
      await driver.connectScale(scale);
      await driver.wait(6000);
      // It is left as it is, as every scale that comes to a brew.
      expect(new Set(weights())).toEqual(new Set([80]));
      expect(weights().length).toBe(60);
      expect(scale.commands).toEqual([]);
    });

    describe('with a delay after the tap,', () => {
      const settings = {
        ...TARES_AT_START,
        brew_timer_start_delay_active: true,
        brew_timer_start_delay_time: 5,
      };

      it('leave every number to it where the attempt of a brew before finds it in that', async () => {
        await openForm(true, { settings });
        await driver.press('start');
        await driver.wait(3000);
        lose({ ms: 6000, inVain: false });
        await driver.wait(500);
        await driver.press('finish');
        await driver.press('reset');
        expect(scale.commands).withContext('in that brew').toEqual([]);

        await driver.tap('start');
        await driver.wait(40_000);
        const { brew, flow } = driver.result();
        expect(phase()).toBe('done');
        expect(inNumbers(flow)).toEqual(METICULOUS_SHOT_IN_NUMBERS);
        expect([brew.brew_time, brew.brew_beverage_quantity]).toEqual([30, 36]);
        // It was away at the tap, so the scale was made ready.
        expect(scale.commands).toEqual(TAKES_OVER.slice(0, 3));
      });

      for (const [start, chosen] of [
        ['start', true],
        ['waitForMachine', false],
      ] as const) {
        test(`weigh all of it as well where that breaks it ("${start}")`, async () => {
          expectUnseen([jasmine.stringContaining('could not connect')]);
          await openForm(chosen, { settings });
          await driver.tap(start);
          await driver.wait(2000);
          expect(scale.commands).withContext('at the tap').toEqual([]);
          lose({ ms: 3000, inVain: true });
          await driver.wait(3700);
          expect(phase()).not.toBe('before');
          await driver.play(
            weighed(28, (second) => Math.max(0, second - 8) * 1.9),
          );
          await driver.wait(3000);

          const { brew, flow } = driver.result();
          expect(phase()).toBe('done');
          expect(brew.brew_beverage_quantity).toBe(37.8);
          expect(brew.coffee_first_drip_time).toBe(8);
          expect(weights().length).toBeGreaterThan(280);
          expect(weights()).not.toContain(80);
          expect(flow.weight[0].brew_time).toBe('0.0');
          expect(scale.commands).toEqual([...TAKES_OVER, 'STOP']);
        });
      }

      test('weigh what is put on the scale in that where the tap has tared it, as in every brew', async () => {
        expectUnseen([jasmine.stringContaining('could not connect')]);
        await open({ chosen: true, ms: 20, inVain: true }, { settings });
        await driver.tap('start');
        await driver.wait(2000);
        scale.put({ vessel: 130 });
        await driver.wait(4500);
        expect(phase()).toBe('running');
        expect(new Set(weights())).toEqual(new Set([50]));
        expect(scale.commands).toEqual(TAKES_OVER);
      });
    });

    it('go on to weigh where somebody has started the timer by hand before it answers', async () => {
      await open({ chosen: false, ms: 3000, inVain: false });
      await driver.press('waitForMachine');
      await driver.wait(1000);
      await driver.press('timer');
      scale.put({ brew: 5 });
      await driver.wait(4000);
      expect(weights().length).toBe(40);

      machine.brew();
      await driver.wait(4000);
      expect(weights().length).toBe(80);
      expect(new Set(weights())).toEqual(new Set([5]));
      expect(pressures().length).toBeGreaterThan(20);
    });
  });
});
