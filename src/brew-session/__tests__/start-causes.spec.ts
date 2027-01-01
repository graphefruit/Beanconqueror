import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { ISettings } from '../../interfaces/settings/iSettings';
import type { StartCause } from '../rules/start-rules';
import { BleScale, SCALES } from './ble-scales';
import { BlePressureSensor, BleThermometer } from './ble-sensors';
import { BrewSessionDriver, BrewSetup } from './brew-session-driver';
import {
  aMeticulous,
  MachineStub,
  MeticulousStub,
  SanremoStub,
  STOP_P1,
} from './machine-stubs';
import { Move2Stub } from './move2-stub';
import { importedMachineStub } from './silent-machine-stubs';
import { useBrewWithDevices } from './use-brew-with-devices';
import { chooseStartScript, XeniaStub } from './xenia-stub';
import { YoumodStub } from './youmod-stub';

const { ESPRESSO, POUR_OVER } = PREPARATION_STYLE_TYPE;
const {
  LISTENING,
  PROFILE_P1_CONTROLLING,
  PROFILE_P2_CONTROLLING,
  PROFILE_P3_CONTROLLING,
  MANUAL_CONTROLLING,
  SLOT_CONTROLLING,
} = SanremoYOUMode;

/** All that can start a brew by itself is switched on. */
const STARTED_BY_ALL: Partial<ISettings> = {
  bluetooth_scale_listening_threshold_active: true,
  pressure_threshold_active: true,
  temperature_threshold_active: true,
};

/** What comes of a cause: the brew begins, with a start for the machine or without, or it does not. */
type Outcome =
  'the brew' | 'the brew and the machine' | 'the wait for it' | 'nothing';
/** "Start now" is what the main button offers in the wait for the first weight. */
type Cause = Exclude<StartCause, 'startNow'>;
type Row = Readonly<Record<Cause, Outcome>>;

/** The shot of the brew is one that nobody tells the app of. */
const UNSEEN: Row = {
  button: 'the brew',
  scaleWeight: 'the brew',
  scaleButton: 'the brew',
  pressure: 'the brew',
  temperature: 'the brew',
  machine: 'nothing',
};
/** A tap starts it, and nothing else does. */
const BY_THE_APP: Row = {
  button: 'the brew and the machine',
  scaleWeight: 'nothing',
  scaleButton: 'the brew',
  pressure: 'nothing',
  temperature: 'nothing',
  machine: 'nothing',
};
/** Somebody starts it at the machine, which tells the app of it once that waits. */
const AT_THE_MACHINE: Row = { ...BY_THE_APP, button: 'the wait for it' };
/** The machine weighs the coffee itself, so the scale has no part in the brew. */
const WEIGHED_BY_IT = { scaleButton: 'nothing' } as const;
/** It measures both itself, so the sensors have none either. */
const MEASURED_BY_IT = { pressure: 'nothing', temperature: 'nothing' } as const;

const sanremo = (mode: SanremoYOUMode) => () => new SanremoStub({ mode });

const MACHINES: readonly [
  name: string,
  make: () => MachineStub | undefined,
  row: Row,
][] = [
  ['no machine', () => undefined, UNSEEN],
  ['a GaggiMate', () => importedMachineStub('GAGGIMATE'), UNSEEN],
  ['a Gaggiuino', () => importedMachineStub('GAGGIUINO'), UNSEEN],
  [
    'a Xenia without a start script',
    () => new XeniaStub({ start: 0 }),
    { ...UNSEEN, ...MEASURED_BY_IT },
  ],
  ['a Xenia with a start script', () => new XeniaStub(), BY_THE_APP],
  ['a Move 2', () => new Move2Stub(), BY_THE_APP],
  [
    'a Meticulous with a profile',
    () => aMeticulous(),
    { ...BY_THE_APP, ...WEIGHED_BY_IT },
  ],
  [
    'a Meticulous without a profile',
    () => aMeticulous({ chosen: false }),
    { ...AT_THE_MACHINE, ...WEIGHED_BY_IT },
  ],
  ['P1 of a Sanremo YOU', sanremo(PROFILE_P1_CONTROLLING), BY_THE_APP],
  ['P2 of a Sanremo YOU', sanremo(PROFILE_P2_CONTROLLING), BY_THE_APP],
  ['P3 of a Sanremo YOU', sanremo(PROFILE_P3_CONTROLLING), BY_THE_APP],
  [
    'the manual program of a Sanremo YOU',
    sanremo(MANUAL_CONTROLLING),
    BY_THE_APP,
  ],
  [
    'a place of a Sanremo YOU',
    () => new YoumodStub({ mode: SLOT_CONTROLLING, place: 12 }),
    BY_THE_APP,
  ],
  ['a Sanremo YOU that is only recorded', sanremo(LISTENING), AT_THE_MACHINE],
];

/**
 * Each cause of a start beside each machine and what is chosen at it: what it
 * starts. A machine is started by a tap in the app and by nothing else.
 */
describe('What starts a brew', () => {
  let driver: BrewSessionDriver;
  const { openWith, openBaristaMode, phase, commands } = useBrewWithDevices(
    (own) => (driver = own),
  );

  let scale: BleScale;
  let pressure: BlePressureSensor;
  let thermometer: BleThermometer;
  let machine: MachineStub | undefined;

  beforeEach(() => {
    scale = new BleScale(SCALES.lunar);
    pressure = new BlePressureSensor();
    thermometer = new BleThermometer();
  });

  /** Taps the button for the first weight, where the bar has one. */
  const waitForScale = async () => {
    const { main, side } = driver.buttons();
    if ([main, ...side].includes('waitForScale')) {
      await driver.press('waitForScale');
    }
  };
  /** A shot begins at the machine, as far as it can tell of one. */
  const startThere = () => {
    if (machine instanceof SanremoStub) {
      machine.pressProgram(1);
    } else if (machine instanceof MeticulousStub) {
      machine.brew();
    }
  };

  const HAPPENS: Readonly<Record<Cause, () => Promise<void> | void>> = {
    button: async () => {
      await waitForScale();
      const { main } = driver.buttons();
      await driver.press(main);
    },
    scaleWeight: async () => {
      await waitForScale();
      scale.put({ vessel: 150 });
    },
    scaleButton: () => scale.pressButton('start'),
    pressure: () => pressure.put(5),
    temperature: () => thermometer.put(95),
    machine: startThere,
  };
  /** As before each of them. */
  const calmDown = async () => {
    scale.put({ vessel: 0 });
    pressure.put(0);
    thermometer.put(60);
    if (machine instanceof SanremoStub) {
      machine.endShot();
    }
    // Nobody can end that of a Meticulous before its thirty seconds are over.
    await driver.wait(machine instanceof MeticulousStub ? 32_000 : 1000);
  };

  const isRecorded = () => {
    const { weight, pressureFlow, temperatureFlow } = driver.result().flow;
    return [weight, pressureFlow, temperatureFlow].some(
      ({ length }) => length > 0,
    );
  };
  /** Lets it happen and sets the form back. */
  const outcomeOf = async (cause: Cause): Promise<Outcome> => {
    const { length } = commands();
    await HAPPENS[cause]();
    await driver.wait(2000);
    const isTold = commands().length > length;
    const reached = phase();
    if (reached === 'before') {
      expect(isTold).withContext(cause).toBeFalse();
      await calmDown();
      return 'nothing';
    }
    const awaits = driver.buttons().main === 'stopWaiting';
    await driver.press(driver.buttons().main);
    if (!awaits) {
      expect(isRecorded()).withContext(cause).toBeTrue();
      await driver.press('reset');
    }
    await calmDown();
    if (awaits) {
      return 'the wait for it';
    }
    return isTold ? 'the brew and the machine' : 'the brew';
  };

  for (const [name, make, row] of MACHINES) {
    for (const [style, brewed, expected] of [
      [ESPRESSO, 'an espresso', row],
      // The pressure of a sensor counts for espresso only.
      [POUR_OVER, 'a pour-over', { ...row, pressure: 'nothing' }],
    ] as const) {
      it(`beside ${name}, for ${brewed}`, async () => {
        machine = make();
        await openWith(
          { scale, pressure, thermometer },
          { style, machine, settings: STARTED_BY_ALL },
        );
        await calmDown();

        const outcomes = {} as Record<Cause, Outcome>;
        for (const cause of [
          'machine',
          'pressure',
          'temperature',
          'scaleWeight',
          'scaleButton',
          'button',
        ] as const) {
          outcomes[cause] = await outcomeOf(cause);
        }

        expect(outcomes).toEqual(expected);
      });
    }
  }

  describe('while the scale still gets its time for the tare that a hot thermometer asks for', () => {
    const openWithCup = async (setup: Partial<BrewSetup> = {}) => {
      await openWith(
        { scale, pressure, thermometer },
        {
          style: ESPRESSO,
          // Such a scale is not set back yet when the form is there.
          unanswered: true,
          ...setup,
          settings: {
            pressure_threshold_active: true,
            temperature_threshold_active: true,
            ...setup.settings,
          },
        },
      );
      scale.put({ vessel: 250 });
      thermometer.put(60);
      await driver.wait(5000);
    };
    const heatUp = async () => {
      thermometer.put(95);
      await driver.wait(300);
      expect(phase()).withContext('with the tare under way').toBe('before');
    };

    for (const [name, happens] of [
      ['the pressure', () => pressure.put(9)],
      ['the button of the scale', () => scale.pressButton('start')],
      ['a tap', () => driver.press('start')],
    ] as const) {
      for (const bluetooth_command_delay of [900, 1500]) {
        it(`${name}, whose clock runs on when the thermometer comes ${bluetooth_command_delay} ms later`, async () => {
          await openWithCup({ settings: { bluetooth_command_delay } });
          const told = driver.result().messages;
          await heatUp();
          await happens();
          await driver.wait(2150);

          const { brew, messages } = driver.result();
          expect([phase(), brew.brew_time]).toEqual(['running', 2]);
          expect(messages).toEqual(told);
        });
      }
    }

    it('nothing, once a machine is chosen by then that the app starts', async () => {
      await openWithCup({
        machine: new XeniaStub({ start: 0 }),
        settings: { bluetooth_command_delay: 900 },
      });
      await heatUp();
      await chooseStartScript(driver, 1);
      await driver.wait(2000);
      expect([phase(), commands()]).toEqual(['before', []]);
    });
  });

  it('in the barista mode, which has no button for it: the machine alone, not even the button of the scale', async () => {
    machine = new SanremoStub({ stored: { stopAtWeightP1: 36 } });
    await openBaristaMode({
      machine,
      scale: undefined,
      devices: { scale, pressure, thermometer },
      settings: STARTED_BY_ALL,
    });
    await calmDown();

    const begun: Cause[] = [];
    for (const cause of [
      'pressure',
      'temperature',
      'scaleWeight',
      'scaleButton',
      'machine',
    ] as const) {
      if (cause === 'scaleWeight') {
        scale.put({ vessel: 150 });
      } else {
        await HAPPENS[cause]();
      }
      await driver.wait(2000);
      if (driver.result().brew.brew_time > 0) {
        begun.push(cause);
        scale.pressButton('stop');
        await driver.wait(1500);
      }
      await calmDown();
      await driver.wait(3000);
    }

    expect(begun).toEqual(['machine']);
    expect(commands()).withContext('with its stop button').toEqual([STOP_P1]);
  });
});
