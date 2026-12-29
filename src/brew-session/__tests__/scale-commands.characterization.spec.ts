import { ScaleType } from '../../classes/devices/types';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { ISettings } from '../../interfaces/settings/iSettings';
import { Told } from '../../test-utils/fake-bluetooth';
import { itKnownWrong, wrongToday } from '../../test-utils/known-wrong';
import { BleScale, SCALES } from './ble-scales';
import { BlePressureSensor } from './ble-sensors';
import { BrewSessionDriver, BrewSetup } from './brew-session-driver';
import { aMeticulous, MeticulousStub, SanremoStub } from './machine-stubs';
import { SET_BACK } from './recorded-devices';
import { twoScales } from './two-scales';
import { useBrewWithDevices } from './use-brew-with-devices';

const { ESPRESSO } = PREPARATION_STYLE_TYPE;

/** SET_BACK with the time a scale gets for each command. */
const SET_BACK_IN_TURN: Told = [
  [0, 'TARE'],
  [50, 'STOP'],
  [100, 'RESET'],
];

/**
 * What the app tells a scale from opening a brew to leaving it. The driver of
 * the scale puts it into bytes, so it is told here what a real one would get.
 */
describe('A scale in a brew', () => {
  let driver: BrewSessionDriver;
  const { openWith, weights } = useBrewWithDevices((own) => (driver = own));

  describe('that opens', () => {
    const toldOnOpening = (settings: Partial<ISettings> = {}) => {
      const scale = new BleScale();
      return scale.toldDuring(() => openWith({ scale }, { settings }));
    };

    it('is tared at once, then stopped and set back, one after the other', async () => {
      expect(await toldOnOpening()).toEqual(SET_BACK_IN_TURN);
    });

    it('gets as much time for each command as the settings say', async () => {
      expect(await toldOnOpening({ bluetooth_command_delay: 200 })).toEqual([
        [0, 'TARE'],
        [200, 'STOP'],
        [400, 'RESET'],
      ]);
    });

    it('gets as much time as it needs itself where two scales are set up', async () => {
      expect(
        await toldOnOpening(
          twoScales(
            { espresso: 'other', filter: 'scale' },
            {
              type: ScaleType.EUREKAPRECISA,
              commandDelays: { scale: 300 },
            },
          ),
        ),
      ).toEqual([
        [0, 'TARE'],
        [300, 'STOP'],
        [600, 'RESET'],
      ]);
    });

    const switches: readonly [keyof ISettings, first: string, next: string][] =
      [
        ['bluetooth_scale_tare_on_brew', 'STOP', 'RESET'],
        ['bluetooth_scale_stop_timer_on_brew', 'TARE', 'RESET'],
        ['bluetooth_scale_reset_timer_on_brew', 'TARE', 'STOP'],
      ];
    for (const [setting, first, next] of switches) {
      it(`is told the rest without a gap while ${setting} is off`, async () => {
        expect(await toldOnOpening({ [setting]: false })).toEqual([
          [0, first],
          [50, next],
        ]);
      });
    }

    it('is left alone while all three are off', async () => {
      const off = Object.fromEntries(switches.map(([key]) => [key, false]));
      expect(await toldOnOpening(off)).toEqual([]);
    });
  });

  describe('that opens beside a Meticulous, which weighs the coffee itself,', () => {
    let machine: MeticulousStub;

    beforeEach(() => (machine = aMeticulous()));

    /** Opens the form with that method and one without a machine, unless `other` has one. */
    const openBeside = async (
      other: BrewSetup['otherMethod'] = {},
      settings: Partial<ISettings> = {},
    ) => {
      const scale = new BleScale();
      const told = await scale.commandsDuring(() =>
        openWith(
          { scale },
          { style: ESPRESSO, machine, otherMethod: other, settings },
        ),
      );
      expect(told).withContext('beside it').toEqual([]);
      return scale;
    };

    it('is set back once a method without a machine is chosen, before the brew starts its timer', async () => {
      const scale = await openBeside();
      const change = () => scale.commandsDuring(() => driver.changeMethod());
      expect(await change()).toEqual(SET_BACK);
      expect([await change(), await change()])
        .withContext('there and back')
        .toEqual([[], []]);
      expect(await scale.commandsDuring(() => driver.press('start'))).toEqual([
        'START',
      ]);
    });

    it('is set back as well where the brew was reset before', async () => {
      const scale = await openBeside();
      await driver.press('start');
      await driver.wait(3000);
      await driver.press('finish');
      await driver.press('reset');
      expect(scale.commands).toEqual([]);
      expect(await scale.commandsDuring(() => driver.changeMethod())).toEqual(
        SET_BACK,
      );
    });

    for (const [when, before] of [
      ['since the form is open', () => driver.wait(0)],
      [
        'since the brew was reset',
        async () => {
          await driver.press('start');
          await driver.press('finish');
          await driver.press('reset');
        },
      ],
    ] as const) {
      it(`is not tared where beans are weighed on it ${when}, only its timer is set back`, async () => {
        const scale = await openBeside();
        await before();
        scale.put({ brew: 18 });
        await driver.wait(500);
        const change = () => driver.changeMethod();
        expect(await scale.commandsDuring(change)).toEqual(['STOP', 'RESET']);
        expect(driver.result().live.weight).toBe(18);

        scale.put({ brew: 0 });
        await driver.wait(500);
        expect(driver.result().live.weight).toBe(0);
        scale.put({ vessel: 80 });
        await driver.wait(500);
        const start = () => driver.press('start');
        expect(await scale.commandsDuring(start)).toEqual(['TARE', 'START']);
      });
    }

    it('is set back once, with the reset, where the method was changed in the brew', async () => {
      const scale = await openBeside();
      await driver.press('start');
      await driver.changeMethod();
      await driver.press('finish');
      expect(scale.commands).toEqual([]);
      expect(await scale.commandsDuring(() => driver.press('reset'))).toEqual(
        SET_BACK,
      );
    });

    it('is then told only what the settings say for a brew that opens', async () => {
      const scale = await openBeside(
        {},
        {
          bluetooth_scale_tare_on_brew: false,
          bluetooth_scale_stop_timer_on_brew: false,
        },
      );
      expect(await scale.commandsDuring(() => driver.changeMethod())).toEqual([
        'RESET',
      ]);
    });

    it('is left alone when the other method has one as well, also while that connects', async () => {
      const scale = await openBeside({ machine });
      machine.connectsAfter = 700;
      expect(await scale.commandsDuring(() => driver.changeMethod())).toEqual(
        [],
      );
    });
  });

  describe('from the start to leaving', () => {
    /** Runs a brew that goes on after "Done" and is reset in the end. */
    const toldInSteps = async (
      scale: BleScale,
      settings: Partial<ISettings> = {},
    ) => {
      const step = (run: () => Promise<void>) =>
        scale.toldDuring(async () => {
          await run();
          // Some take a command with their next reading, others get it twice.
          await driver.wait(500);
        });
      return {
        open: await step(() => openWith({ scale }, { settings })),
        start: await step(() => driver.press('start')),
        finish: await step(() => driver.press('finish')),
        resume: await step(() => driver.press('resume')),
        finishAgain: await step(() => driver.press('finish')),
        reset: await step(() => driver.press('reset')),
        leave: await step(() => driver.leave()),
        afterwards: await step(() => driver.wait(3000)),
      };
    };

    it('runs its timer along, without a delay after the tap', async () => {
      expect(await toldInSteps(new BleScale())).toEqual({
        open: SET_BACK_IN_TURN,
        start: [[0, 'START']],
        finish: [[0, 'STOP']],
        resume: [[0, 'START']],
        finishAgain: [[0, 'STOP']],
        reset: SET_BACK_IN_TURN,
        leave: [[0, 'STOP']],
        afterwards: [],
      });
    });

    /** A matcher stands for a command that is wrong today. */
    type Steps = Readonly<
      Record<
        keyof Awaited<ReturnType<typeof toldInSteps>>,
        (string | jasmine.AsymmetricMatcher<unknown>)[]
      >
    >;
    const ONCE: Steps = {
      open: SET_BACK,
      start: ['START'],
      finish: ['STOP'],
      resume: ['START'],
      finishAgain: ['STOP'],
      reset: SET_BACK,
      leave: ['STOP'],
      afterwards: [],
    };
    const TWICE: Steps = {
      open: [...SET_BACK, ...SET_BACK],
      start: ['START', 'START'],
      finish: ['STOP', 'STOP'],
      resume: ['START', 'START'],
      finishAgain: ['STOP', 'STOP'],
      reset: [...SET_BACK, ...SET_BACK],
      leave: ['STOP', 'STOP'],
      afterwards: [],
    };
    const setBackWith = (...commands: Steps['open']): Steps => ({
      ...ONCE,
      open: commands,
      reset: commands,
    });
    const VARIA_RESET = 'is set back with a checksum that fits (variaAku)';
    const kinds: readonly [keyof typeof SCALES, Steps][] = [
      ['lunar', ONCE],
      ['pyxis', ONCE],
      ['variaAku', setBackWith('TARE', 'STOP', wrongToday(VARIA_RESET))],
      ['decent', TWICE],
      ['espressi', TWICE],
      // The app knows no reset for them.
      ['difluid', setBackWith('TARE', 'STOP')],
      ['difluidTi', setBackWith('TARE', 'STOP')],
    ];
    const wordsOf = (told: Awaited<ReturnType<typeof toldInSteps>>) =>
      Object.fromEntries(
        Object.entries(told).map(([step, commandsOfIt]) => [
          step,
          commandsOfIt.map(([, command]) => command),
        ]),
      );
    for (const [kind, commands] of kinds) {
      it(`is told so in its own words (${kind})`, async () => {
        const told = await toldInSteps(new BleScale(SCALES[kind]));
        expect(wordsOf(told)).toEqual(commands);
      });
    }

    it('is told so on the open protocol where that is chosen for it (lunar)', async () => {
      const told = await toldInSteps(new BleScale(SCALES.lunarOpen), {
        bluetooth_scale_acaia_connection_mode: 'V3',
      });
      expect(wordsOf(told)).toEqual(ONCE);
    });

    itKnownWrong(
      VARIA_RESET,
      'its last byte is 89 instead of 8A; whether the scale takes it all the same is not known',
      async () => {
        const scale = new BleScale(SCALES.variaAku);
        expect(await scale.commandsDuring(() => openWith({ scale }))).toEqual(
          SET_BACK,
        );
      },
    );
  });

  describe('whose form is left while it still opens', () => {
    let scale: BleScale;

    /** Goes on between two commands, which are far apart here. */
    beforeEach(async () => {
      scale = new BleScale();
      await openWith(
        { scale },
        { settings: { bluetooth_command_delay: 1500 }, unanswered: true },
      );
      expect(scale.commands).toEqual(['TARE', 'STOP']);
    });

    it('is told nothing more than to stop its timer', async () => {
      const told = await scale.commandsDuring(async () => {
        await driver.leave();
        await driver.wait(5000);
      });
      expect(told).toEqual(['STOP']);
    });

    it('is let go', async () => {
      await driver.leave();
      await driver.wait(5000);
      expect(driver.running()).toEqual([]);
    });
  });

  describe('whose brew is started while the form still sets it back', () => {
    let scale: BleScale;

    beforeEach(async () => {
      scale = new BleScale();
      await openWith(
        { scale },
        { settings: { bluetooth_command_delay: 1500 }, unanswered: true },
      );
      expect(scale.commands).toEqual(['TARE', 'STOP']);
    });

    it('is recorded from the start', async () => {
      await driver.press('start');
      await driver.wait(5000);
      expect(weights().length).toBe(50);
    });

    it('runs its timer along', async () => {
      const told = await scale.commandsDuring(async () => {
        await driver.press('start');
        await driver.wait(5000);
      });
      expect(told).toEqual(['START']);
    });
  });

  it('is not set back in a brew that began before the machine had answered', async () => {
    const machine = new SanremoStub();
    machine.answersAfter = 5000;
    const scale = new BleScale(SCALES.lunar);
    await openWith({ scale }, { style: ESPRESSO, machine, unanswered: true });

    const told = await scale.commandsDuring(async () => {
      // By then only the scale can start one.
      scale.pressButton('start');
      await driver.wait(10_000);
    });

    expect(told).toEqual([]);
    expect(driver.result().brew.brew_time).toBe(10);
    expect(weights().length).toBe(100);
  });

  describe('that is reset, and started before all of that is done', () => {
    let scale: BleScale;
    let sensor: BlePressureSensor;

    beforeEach(async () => {
      scale = new BleScale(SCALES.lunar);
      sensor = new BlePressureSensor();
      await openWith(
        { scale, pressure: sensor },
        { style: ESPRESSO, settings: { bluetooth_command_delay: 500 } },
      );
      await driver.press('start');
      sensor.put(9);
      await driver.wait(3000);
      await driver.press('finish');
      await driver.tap('reset');
      await driver.wait(700);
      scale.pressButton('start');
    });

    it('is told nothing more of it', async () => {
      const told = await scale.commandsDuring(() => driver.wait(5000));
      expect(told).toEqual([]);
    });

    it('is recorded from the start, and the pressure beside it', async () => {
      await driver.wait(5000);
      const { brew, flow } = driver.result();
      expect(brew.brew_time).toBe(5);
      expect(weights().length).toBe(50);
      expect(flow.pressureFlow.length).toBeGreaterThan(40);
    });
  });

  describe('that is edited', () => {
    let scale: BleScale;
    const edit = () => openWith({ scale }, { mode: 'edit' });

    beforeEach(() => {
      scale = new BleScale();
    });

    it('is left alone when a stored brew is opened to edit it', async () => {
      expect(await scale.commandsDuring(edit)).toEqual([]);
    });

    it('is left alone when editing is left without a new recording', async () => {
      await edit();
      expect(await scale.commandsDuring(() => driver.leave())).toEqual([]);
    });

    it('runs its timer along when the brew is recorded anew', async () => {
      await edit();
      const told = (step: () => Promise<void>) => scale.toldDuring(step);

      expect(await told(() => driver.press('reset'))).toEqual(SET_BACK_IN_TURN);
      expect(await told(() => driver.press('start'))).toEqual([[0, 'START']]);
      expect(await told(() => driver.press('finish'))).toEqual([[0, 'STOP']]);
      expect(await told(() => driver.leave())).toEqual([[0, 'STOP']]);
    });
  });
});
