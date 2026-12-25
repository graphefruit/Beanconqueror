import { SCALE_TIMER_COMMAND } from '../../classes/devices/bluetoothDevice';
import { PreparationDeviceType } from '../../classes/preparationDevice';
import { GaggimateDevice } from '../../classes/preparationDevice/gaggimate/gaggimateDevice';
import { GaggiuinoDevice } from '../../classes/preparationDevice/gaggiuino/gaggiuinoDevice';
import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { jsonCopy } from '../../stores/core/read-only';
import { STEADY_POUR } from './brew-in-numbers';
import { BrewSessionDriver } from './brew-session-driver';
import {
  aMeticulous,
  MachineStub,
  MeticulousStub,
  SanremoStub,
} from './machine-stubs';
import { MOVE2, Move2Stub } from './move2-stub';
import { RecordedPressure, RecordedScale } from './recorded-devices';
import stopAtWeight from './recordings/stop-at-weight.json';
import { importedMachineStub } from './silent-machine-stubs';
import { useBrewSession } from './use-brew-session';
import {
  OVERVIEW,
  runScript,
  SCRIPTS,
  STOP_SCRIPT,
  XeniaStub,
} from './xenia-stub';

const { ESPRESSO, POUR_OVER } = PREPARATION_STYLE_TYPE;

/** One whose shots are only imported, and which the app knows to be there or away after three seconds. */
const importedLate = (type: 'GAGGIMATE' | 'GAGGIUINO', isThere = true) => {
  const driver = type === 'GAGGIMATE' ? GaggimateDevice : GaggiuinoDevice;
  return {
    ...importedMachineStub(type),
    install: () => {
      spyOn(driver.prototype, 'deviceConnected').and.callFake(
        () =>
          new Promise((resolve, reject) =>
            setTimeout(isThere ? () => resolve(true) : reject, 3000),
          ),
      );
    },
  };
};
const xeniaLate = (isThere = true) => {
  const machine = new XeniaStub({ start: 3 });
  machine.answersAfter = 3000;
  if (!isThere) {
    machine.silent.add(OVERVIEW);
  }
  return machine;
};

/** The machines that are away when the brew is opened, with what was chosen at each for the brew before. */
const AWAY: Readonly<Record<string, () => MachineStub>> = {
  'Sanremo YOU': () =>
    Object.assign(
      new SanremoStub({
        mode: SanremoYOUMode.PROFILE_P2_CONTROLLING,
        stopAtWeight: 38,
      }),
      { unreachable: true },
    ),
  Meticulous: () =>
    new MeticulousStub({
      profiles: { a: 'Profile' },
      chosen: 'a',
      unreachable: true,
    }),
  'Move 2': () => {
    const machine = new Move2Stub({
      stopAtWeight: 36,
      preinfusion: { start: 2, time: 4 },
    });
    machine.goAway();
    return machine;
  },
  GaggiMate: () => importedLate('GAGGIMATE', false),
  Gaggiuino: () => importedLate('GAGGIUINO', false),
};

/** A machine that is not there yet, or not completely, when its brew begins. */
describe('Brew session', () => {
  let driver: BrewSessionDriver;
  const { expectUnseen, openEspresso, phase, commands } = useBrewSession(
    (own) => (driver = own),
  );

  for (const [name, answersLate, asked = 0] of [
    ['Xenia', () => xeniaLate()],
    ['Xenia whose scripts still load', () => xeniaLate(), 2000],
    ['Move 2', () => new Move2Stub({ foundAfter: 3000 })],
    ['Meticulous', () => Object.assign(aMeticulous(), { connectsAfter: 3000 })],
    [
      'Sanremo YOU',
      () => Object.assign(new SanremoStub(), { answersAfter: 3000 }),
    ],
    ['GaggiMate', () => importedLate('GAGGIMATE')],
    ['Gaggiuino', () => importedLate('GAGGIUINO')],
  ] as const) {
    it(`leaves a ${name} alone that answers only once another method was chosen`, async () => {
      await openEspresso({
        machine: answersLate(),
        otherMethod: {},
        scale: undefined,
        unanswered: true,
        dose: undefined,
      });
      await driver.wait(asked);
      await driver.changeMethod();
      await driver.wait(15_000);
      expect(driver.buttons().main).toBe('start');

      await driver.press('start');
      await driver.wait(5000);
      expect(commands()).toEqual([]);
      expect(phase()).toBe('running');
      const { brew, flow, messages } = driver.result();
      expect(brew.preparationDeviceBrew.type).toBe(PreparationDeviceType.NONE);
      expect(flow.pressureFlow).toEqual([]);
      expect(messages).toEqual([]);
    });
  }

  for (const [name, away] of [
    ['Xenia', () => xeniaLate(false)],
    ['GaggiMate', () => importedLate('GAGGIMATE', false)],
    ['Gaggiuino', () => importedLate('GAGGIUINO', false)],
  ] as const) {
    it(`says nothing of a ${name} that is away once the form is left`, async () => {
      if (name === 'Xenia') {
        expectUnseen([
          jasmine.stringContaining('getOverview'),
          jasmine.stringContaining('deviceConnected'),
        ]);
      }
      await openEspresso({
        machine: away(),
        unanswered: true,
        dose: undefined,
      });
      await driver.leave();
      await driver.wait(10_000);
      expect(driver.result().messages).toEqual([]);
      expect(driver.isCovered()).toBeFalse();
    });
  }

  describe('with a machine that is away', () => {
    /** Brews by hand, and returns what is stored of the machine then. */
    const brewWithout = async (machine: MachineStub) => {
      await openEspresso({ machine, unanswered: true, dose: undefined });
      // The phone looks for a Bluetooth machine for a while.
      await driver.wait(15_000);
      expect(driver.result().messages).toEqual([
        jasmine.stringContaining('ERROR_CONNECTION_COULD_NOT_BE_ESTABLISHED'),
      ]);
      await driver.press('start');
      await driver.wait(5000);
      await driver.press('finish');
      await driver.press('save');
      const [{ brew }] = driver.result().brews;
      return brew.preparationDeviceBrew;
    };

    for (const [name, away] of Object.entries(AWAY)) {
      it(`stores which one it was and what is chosen at it: ${name}`, async () => {
        if (name === 'Sanremo YOU') {
          expectUnseen([jasmine.stringContaining('deviceConnected')]);
        }
        const machine = away();

        const { type, params } = await brewWithout(machine);

        expect(type).toBe(machine.connection.type);
        // As it is stored, which leaves out what has no value.
        const chosen = jsonCopy({ ...machine.brewParams });
        expect(params).toEqual(jasmine.objectContaining(chosen));
      });
    }

    it('stores no Xenia, whose scripts only the machine itself knows', async () => {
      expectUnseen([
        jasmine.stringContaining('getOverview'),
        jasmine.stringContaining('deviceConnected'),
      ]);

      const { type } = await brewWithout(xeniaLate(false));

      expect(type).toBe(PreparationDeviceType.NONE);
    });
  });

  describe('a Move 2 that is chosen in the middle of a brew', () => {
    let machine: Move2Stub;

    beforeEach(async () => {
      machine = new Move2Stub({ stopAtWeight: 36 });
      await openEspresso({ otherMethod: { machine } });
      await driver.press('start');
      await driver.changeMethod();
      expect(phase()).toBe('running');
    });

    it('is stopped with "Done", for somebody can have started it', async () => {
      await driver.press('finish');
      expect(commands().at(-1)).toBe(MOVE2.STOP);
      expect(driver.result().messages).toEqual([]);
    });

    it('is said not to have taken the stop', async () => {
      machine.refuseCommands();
      await driver.press('finish');
      expect(driver.result().messages).toEqual([
        'PREPARATION_DEVICE.SHOT_STOP_FAILED',
      ]);
    });
  });

  it('stops a Move 2 that is chosen in the middle of a brew at its weight once the scale has come back since', async () => {
    const machine = new Move2Stub({ stopAtWeight: 36 });
    const scale = new RecordedScale();
    await openEspresso({ scale, otherMethod: { machine } });
    await driver.press('start');
    await driver.changeMethod();
    await driver.play(stopAtWeight, { to: 20_000 });
    await driver.disconnectScale();
    await driver.connectScale(scale.connectedAgain());
    expect(commands()).not.toContain(MOVE2.STOP);

    await driver.play(stopAtWeight, { from: 20_000 });
    expect(commands().at(-1)).toBe(MOVE2.STOP);
  });

  describe('with another method that is chosen while a Meticulous is still looked for', () => {
    let sensor: RecordedPressure;

    /** No message covers the form by then. The user goes on before the machine of that method is let go. */
    const change = async (
      from: PREPARATION_STYLE_TYPE,
      to: PREPARATION_STYLE_TYPE,
    ) => {
      sensor = new RecordedPressure();
      await driver.open({
        mode: 'form',
        style: from,
        otherMethod: { style: to },
        machine: Object.assign(aMeticulous(), { connectsAfter: 60_000 }),
        scale: new RecordedScale(),
        pressure: sensor,
        unanswered: true,
      });
      await driver.changeMethod(50);
    };

    for (const [from, to, amounts] of [
      [ESPRESSO, POUR_OVER, { water: 49.5, beverage: 0 }],
      [POUR_OVER, ESPRESSO, { water: 0, beverage: 49.5 }],
    ] as const) {
      it(`brews what is chosen then and not ${from}: ${to}`, async () => {
        await change(from, to);
        await driver.press('start');
        await driver.play(STEADY_POUR, { to: 10_000 });
        await driver.press('finish');

        const { brew } = driver.result();
        expect({
          water: brew.brew_quantity,
          beverage: brew.brew_beverage_quantity,
        }).toEqual(amounts);
      });
    }

    it('takes no pressure for a filter method, and tells its sensor nothing', async () => {
      await change(ESPRESSO, POUR_OVER);
      sensor.put(9);
      await driver.press('start');
      await driver.wait(1000);

      expect(driver.result().flow.pressureFlow).toEqual([]);
      expect(driver.result().toSensor).toEqual([]);
    });
  });

  describe('a Xenia that answers only once the timer runs', () => {
    beforeEach(async () => {
      const machine = new XeniaStub({ firstDrip: 4, atWeight: 5, grams: 34 });
      machine.answersAfter = 3000;
      const scale = new RecordedScale();
      await openEspresso({ scale, otherMethod: { machine } });
      await driver.changeMethod();
      // The message that the machine is looked for covers the app, not the scale.
      scale.pressButton(SCALE_TIMER_COMMAND.START);
      await driver.wait(1000);
      expect(phase()).withContext('while it is looked for').toBe('running');
      await driver.wait(6000);
    });

    it('stops the timer, so that none of its scripts runs', () => {
      expect(phase()).toBe('done');
      expect(driver.result().brew.brew_time).toBe(2);
      expect(commands()).toEqual([]);
      expect(driver.result().messages).toEqual([]);
    });

    it('runs none of them either when the brew then goes on, and is only stopped at the weight', async () => {
      await driver.press('resume');
      await driver.play(stopAtWeight, { to: 20_000 });
      expect(phase()).toBe('running');
      const { brew, flow } = driver.result();
      expect(brew.brew_time).toBe(22);
      expect(brew.coffee_first_drip_time).toBeGreaterThan(2);
      expect(flow.weight.length).toBeGreaterThan(190);
      expect(commands()).toEqual([]);

      await driver.play(stopAtWeight, { from: 20_000, to: 36_000 });
      expect(commands()).toEqual([STOP_SCRIPT]);
    });
  });

  it('starts a Xenia with its chosen script also when the list of the scripts did not load', async () => {
    expectUnseen([
      'XeniaDevice: Error in getScripts(): TypeError: Failed to fetch',
    ]);
    const machine = new XeniaStub({ start: 3 });
    machine.silent.add(SCRIPTS);
    await openEspresso({ machine });
    await driver.press('start');
    expect(commands()).toEqual([runScript(3)]);
  });
});
