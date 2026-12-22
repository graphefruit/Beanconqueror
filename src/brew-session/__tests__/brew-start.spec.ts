import { MeticulousDevice } from '../../classes/preparationDevice/meticulous/meticulousDevice';
import { SanremoYOUDevice } from '../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { BrewBarMain } from '../../interfaces/brew/brew-bar';
import { ISettings } from '../../interfaces/settings/iSettings';
import {
  BrewSessionDriver,
  brewSessionDriver,
  BrewSetup,
} from './brew-session-driver';
import {
  MachineStub,
  MeticulousStub,
  SanremoStub,
  START_P1,
} from './machine-stubs';
import { RecordedScale } from './recorded-devices';
import {
  importedMachineStub,
  move2Stub,
  xeniaStub,
} from './silent-machine-stubs';

const {
  LISTENING,
  MANUAL_CONTROLLING,
  PROFILE_P1_CONTROLLING,
  SLOT_CONTROLLING,
} = SanremoYOUMode;

/** "Start timer automatically?" is on, so the first weight may start a brew. */
const STARTS_BY_WEIGHT: Partial<ISettings> = {
  bluetooth_scale_listening_threshold_active: true,
};

const sanremo = (mode: SanremoYOUMode) => new SanremoStub({ mode });
const meticulous = (chosen = '') =>
  new MeticulousStub({ profiles: { evening: 'Evening' }, chosen });

/** A place of a Sanremo YOU with YOUmod. */
const sanremoPlace = () => {
  const machine = sanremo(SLOT_CONTROLLING);
  Object.assign(machine.brewParams, { slot: 12 });
  return machine;
};

/**
 * Who starts a new espresso: a tap, the machine or a device beside it. The bar
 * offers what fits the machine and what is chosen at it.
 */
describe('Starting a brew', () => {
  let driver: BrewSessionDriver;

  beforeEach(() => (driver = brewSessionDriver()));

  afterEach(async () => {
    expect(await driver.close())
      .withContext('gone wrong unseen, or still going on')
      .toEqual([]);
  });

  const open = (setup: Omit<Partial<BrewSetup>, 'mode' | 'style'>) =>
    driver.open({
      mode: 'form',
      style: PREPARATION_STYLE_TYPE.ESPRESSO,
      ...setup,
    });
  const main = () => driver.buttons().main;
  const phase = () => driver.buttons().phase;
  const told = () => driver.result().toMachine.map(([, command]) => command);
  /** What a screen reader calls the main button: its key, as no texts are loaded. */
  const mainName = () =>
    document.querySelector('app-brew-bar .main').getAttribute('aria-label');

  const machines: readonly [
    name: string,
    machine: () => MachineStub | undefined,
    offered: BrewBarMain,
    told: readonly string[],
  ][] = [
    ['no machine', () => undefined, 'waitForScale', []],
    [
      'P1 of a Sanremo YOU',
      () => sanremo(PROFILE_P1_CONTROLLING),
      'start',
      [START_P1],
    ],
    [
      'the manual program of a Sanremo YOU',
      () => sanremo(MANUAL_CONTROLLING),
      'start',
      ['GET /api/action/man/start'],
    ],
    [
      'a Sanremo YOU that is only recorded',
      () => sanremo(LISTENING),
      'start',
      [],
    ],
    [
      'a profile of a Meticulous',
      () => meticulous('evening'),
      'start',
      ['load evening', 'start'],
    ],
    ['the start script of a Xenia', () => xeniaStub(2), 'start', ['script 2']],
    ['a Xenia without a start script', () => xeniaStub(0), 'waitForScale', []],
    ['a Move 2', () => move2Stub(), 'start', ['start']],
  ];

  for (const [name, make, offered, commands] of machines) {
    it(`offers "${offered}" for ${name}, where the weight could start it too`, async () => {
      await open({
        machine: make(),
        scale: new RecordedScale(),
        settings: STARTS_BY_WEIGHT,
      });
      expect(driver.buttons()).toEqual({
        phase: 'before',
        side: ['tare'],
        main: offered,
      });

      await driver.press(offered);

      expect(told()).toEqual(commands);
    });
  }

  it('offers "start" for a place of a Sanremo YOU', async () => {
    await open({
      machine: sanremoPlace(),
      scale: new RecordedScale(),
      settings: STARTS_BY_WEIGHT,
    });

    expect(main()).toBe('start');
    expect(mainName()).toBe('SANREMO_BREW.START_PLACE_SPOKEN');
  });

  for (const machine of ['GAGGIMATE', 'GAGGIUINO'] as const) {
    it(`waits for the scale beside the import from a ${machine}, and starts with the weight`, async () => {
      const scale = new RecordedScale();
      await open({
        machine: importedMachineStub(machine),
        scale,
        settings: STARTS_BY_WEIGHT,
      });
      expect(driver.buttons()).toEqual({
        phase: 'before',
        side: ['tare', 'waitForScale'],
        main: 'import',
      });

      await driver.press('waitForScale');
      scale.put({ brew: 0.5 });
      await driver.wait(1000);
      expect(phase()).toBe('running');
    });

    it(`starts the timer by hand beside the import from a ${machine} without a scale`, async () => {
      await open({
        machine: importedMachineStub(machine),
        settings: STARTS_BY_WEIGHT,
      });
      expect(driver.buttons().side).toEqual(['timer']);

      await driver.press('timer');
      expect(phase()).toBe('running');
    });
  }

  it('offers what fits the script chosen for a Xenia', async () => {
    await open({
      machine: xeniaStub(0),
      scale: new RecordedScale(),
      settings: STARTS_BY_WEIGHT,
    });
    const choice = [...document.querySelectorAll('ion-select')].find(
      ({ label }) =>
        label === 'PREPARATION_DEVICE.TYPE_XENIA.PRESS_START_SCRIPT',
    );
    const choose = async (value: number) => {
      choice.value = value;
      choice.dispatchEvent(new CustomEvent('ionChange', { detail: { value } }));
      await driver.wait(200);
    };

    await choose(1);
    expect(main()).toBe('start');
    await choose(0);
    expect(main()).toBe('waitForScale');
  });

  it('names no program of a Sanremo YOU that is out of reach', async () => {
    spyOn(SanremoYOUDevice.prototype, 'deviceConnected').and.rejectWith('away');
    await open({ machine: sanremo(PROFILE_P1_CONTROLLING) });

    expect(main()).toBe('start');
    expect(mainName()).toBe('A11Y.START_TIMER');
  });

  for (const [name, make, { prototype }] of [
    [
      'Sanremo YOU',
      () => sanremo(PROFILE_P1_CONTROLLING),
      SanremoYOUDevice as { prototype: SanremoYOUDevice | MeticulousDevice },
    ],
    ['Meticulous', () => meticulous('evening'), MeticulousDevice],
  ] as const) {
    describe(`a ${name} that connects late`, () => {
      let connected: () => void;
      let reads: jasmine.Spy;

      /** Taps "Start"; the machine answers when the test says so. */
      beforeEach(async () => {
        await open({ machine: make() });
        spyOn(prototype, 'connectToSocket').and.returnValue(
          new Promise((resolve) => (connected = () => resolve(true))),
        );
        reads = spyOn(prototype, 'getActualShotData').and.callThrough();
        await driver.press('start');
      });

      it('is not read for a brew that was left meanwhile', async () => {
        await driver.leave();
        reads.calls.reset();
        const waits = driver.result().waits.length;

        connected();
        await driver.wait(1000);

        expect(reads).not.toHaveBeenCalled();
        expect(driver.result().waits.length).toBe(waits);
      });

      it('is read once for a brew that was started again meanwhile', async () => {
        await driver.press('finish');
        await driver.press('reset');
        await driver.press('start');
        reads.calls.reset();

        connected();
        await driver.wait(1000);

        // Ten times a second, not twice as often.
        expect(reads.calls.count()).toBeLessThan(15);
      });
    });
  }

  it('does not read a Meticulous for a brew that was left while it loaded its profile', async () => {
    await open({ machine: meticulous('evening') });
    let loaded: () => void;
    spyOn(MeticulousDevice.prototype, 'loadProfileByID').and.returnValue(
      new Promise((resolve) => (loaded = () => resolve(undefined))),
    );
    await driver.press('start');

    await driver.leave();
    loaded();
    await driver.wait(1000);

    expect(driver.running()).toEqual([]);
    expect(driver.result().waits).toEqual([]);
  });

  it('begins a shot started at a Meticulous with its report', async () => {
    const machine = meticulous();
    await open({ machine });
    machine.brew();

    await driver.press('start');
    await driver.wait(3000);

    expect(told()).toEqual([]);
    expect(phase()).toBe('running');
    expect(driver.result().brew.brew_time).toBe(3);
  });
});
