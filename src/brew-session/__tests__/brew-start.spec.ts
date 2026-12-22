import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { BrewBarMain } from '../../interfaces/brew/brew-bar';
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
import { importedMachineStub, move2Stub } from './silent-machine-stubs';
import { runScript, XeniaStub } from './xenia-stub';

const {
  LISTENING,
  MANUAL_CONTROLLING,
  PROFILE_P1_CONTROLLING,
  SLOT_CONTROLLING,
} = SanremoYOUMode;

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
    ['no machine', () => undefined, 'start', []],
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
    [
      'the start script of a Xenia',
      () => new XeniaStub({ start: 3 }),
      'start',
      [runScript(3)],
    ],
    [
      'a Xenia without a start script',
      () => new XeniaStub({ start: 0 }),
      'start',
      [],
    ],
    ['a Move 2', () => move2Stub(), 'start', ['start']],
  ];

  for (const [name, make, offered, commands] of machines) {
    it(`offers "${offered}" for ${name}`, async () => {
      await open({
        machine: make(),
        scale: new RecordedScale(),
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
    });

    expect(main()).toBe('start');
    expect(mainName()).toBe('SANREMO_BREW.START_PLACE_SPOKEN');
  });

  for (const machine of ['GAGGIMATE', 'GAGGIUINO'] as const) {
    it(`starts the timer by hand beside the import from a ${machine}`, async () => {
      await open({ machine: importedMachineStub(machine) });
      expect(driver.buttons()).toEqual({
        phase: 'before',
        side: ['timer'],
        main: 'import',
      });

      await driver.press('timer');
      expect(phase()).toBe('running');
    });
  }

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
