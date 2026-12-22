import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { itKnownWrong } from '../../test-utils/known-wrong';
import { inNumbers } from './brew-in-numbers';
import {
  BrewSessionDriver,
  brewSessionDriver,
  BrewSetup,
  ENDS_WHEN_DRY,
} from './brew-session-driver';
import { RecordedScale } from './recorded-devices';
import gap from './recordings/gap.json';
import stopAtWeight from './recordings/stop-at-weight.json';
import {
  OVERVIEW,
  runScript,
  SCRIPTS,
  SET_VALUES,
  STOP_SCRIPT,
  XeniaStub,
} from './xenia-stub';

const TEXT = 'PREPARATION_DEVICE.TYPE_XENIA';
/** Lines of the note about what the app told the machine. */
const STOPPED_BY_HAND = `Stop script (Pause button) - ${TEXT}.SCRIPT_LIST_GENERAL_STOP (0)`;
const STOPPED_AT_WEIGHT = `Stop script (Weight reached) - ${TEXT}.SCRIPT_LIST_GENERAL_STOP (0)`;

/**
 * Whole brews with a Xenia, from the taps in the form to the requests of the
 * network. How the requests look for each version of its API is in
 * xeniaDevice.spec.ts.
 */
describe('Brew session', () => {
  let driver: BrewSessionDriver;
  /** What goes wrong without a word to the user: nothing, unless the spec is about it. */
  let unseen: string[] | jasmine.AsymmetricMatcher<unknown>;

  beforeEach(() => {
    driver = brewSessionDriver();
    unseen = [];
  });

  afterEach(async () => {
    expect(await driver.close())
      .withContext('gone wrong unseen')
      .toEqual(unseen as string[]);
  });

  describe('a brew with a Xenia', () => {
    /** Opens the form on a scale; `setup` says what is different. */
    const open = (
      machine: XeniaStub,
      setup: Omit<Partial<BrewSetup>, 'mode' | 'style' | 'machine'> = {},
    ) =>
      driver.open({
        mode: 'form',
        style: PREPARATION_STYLE_TYPE.ESPRESSO,
        machine,
        scale: new RecordedScale(),
        settings: ENDS_WHEN_DRY,
        dose: 18,
        ...setup,
      });
    const start = async (...setup: Parameters<typeof open>) => {
      await open(...setup);
      await driver.press('start');
    };

    const phase = () => driver.buttons().phase;
    const received = () => driver.result().toMachine;
    const commands = () => received().map(([, command]) => command);
    const note = () => driver.result().brew.note.split('\r\n');
    const readings = () => driver.result().flow.pressureFlow.length;
    /** What the app asked the machine for since `asked` was emptied, with the time since then. */
    const asked = (machine: XeniaStub, since: number) =>
      machine.asked.map(({ at, command }) => [at - since, command]);

    it('is asked for its state and its scripts when the form opens, and for nothing more until the start', async () => {
      const machine = new XeniaStub();
      await open(machine);
      await driver.wait(5000);
      expect(machine.asked.map(({ command }) => command)).toEqual([
        OVERVIEW,
        SCRIPTS,
      ]);
      expect(received()).toEqual([]);
    });

    it('runs the chosen script with a tap, and its values are read twice a second', async () => {
      const machine = new XeniaStub();
      await open(machine, { scale: undefined });
      machine.asked.length = 0;
      const tapped = Date.now();
      await driver.press('start');
      await driver.wait(3000);

      expect(received()).toEqual([[0, runScript(3)]]);
      expect(asked(machine, tapped)).toEqual([
        [0, OVERVIEW],
        [500, OVERVIEW],
        [1000, OVERVIEW],
        [1500, OVERVIEW],
        // Whether the script runs, and what the machine is set to.
        [2000, OVERVIEW],
        [2000, OVERVIEW],
        [2500, SET_VALUES],
        [2500, OVERVIEW],
        [3000, OVERVIEW],
      ]);
      const { brew, flow } = driver.result();
      expect(
        flow.pressureFlow.map(({ actual_pressure }) => actual_pressure),
      ).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3]);
      expect(
        new Set(
          flow.temperatureFlow.map(
            ({ actual_temperature }) => actual_temperature,
          ),
        ),
      ).toEqual(new Set([92.7]));
      expect(brew.brew_temperature).toBe(93.4);
      expect(note()).toEqual(['0: Start script - Bloom (3)']);
      expect(driver.result().messages).toEqual([]);
    });

    it('keeps the temperature of the brew when the machine is set to less than 70 degrees', async () => {
      await start(new XeniaStub({ celsius: 65 }));
      await driver.wait(3000);
      expect(driver.result().brew.brew_temperature).toBe(0);
    });

    it('is told to run the script once more when it does not, but no third time', async () => {
      const machine = new XeniaStub();
      machine.ignoresScripts = true;
      await start(machine);
      await driver.wait(10_000);

      expect(received()).toEqual([
        [0, runScript(3)],
        [2000, runScript(3)],
      ]);
      expect(driver.result().messages).toEqual([`${TEXT}.SCRIPT_START_RETRY`]);
      expect(note()).toEqual([
        '0: Start script - Bloom (3)',
        '2: Start script - again - Bloom (3)',
      ]);
    });

    it('runs the script for the first drip once, when the scale sees it', async () => {
      await start(new XeniaStub({ firstDrip: 4 }));
      await driver.play(stopAtWeight, { to: 20_000 });

      expect(commands()).toEqual([runScript(3), runScript(4)]);
      const [[, [ms]], { brew }] = [received(), driver.result()];
      expect(brew.coffee_first_drip_time).toBe(Math.floor(ms / 1000));
      expect(note()).toEqual([
        '0: Start script - Bloom (3)',
        `${brew.coffee_first_drip_time}: First drip script - Long pull (4)`,
      ]);
    });

    it('runs the script for the first drip once with the button, where there is no scale', async () => {
      await start(new XeniaStub({ firstDrip: 4 }), { scale: undefined });
      await driver.wait(6000);
      await driver.press('drip');
      await driver.wait(3000);
      expect(received()).toEqual([
        [0, runScript(3)],
        [6000, runScript(4)],
      ]);
    });

    itKnownWrong(
      'runs no script when the time of the first drip is entered without a shot',
      'every change of that time runs it, where there is no scale',
      async () => {
        await open(new XeniaStub({ firstDrip: 4 }), { scale: undefined });
        await driver.enterFirstDrip(8);
        expect(driver.result().brew.coffee_first_drip_time)
          .withContext('entered')
          .toBe(8);
        expect(commands()).toEqual([]);
      },
    );

    it('runs the script for the weight once, and is recorded until the coffee is dry', async () => {
      await start(new XeniaStub({ atWeight: 5, grams: 34 }));
      await driver.play(stopAtWeight);

      expect(received()).toEqual([
        [0, runScript(3)],
        [32968, runScript(5)],
      ]);
      expect(phase()).toBe('done');
      expect(note()).toEqual([
        '0: Start script - Bloom (3)',
        '32: Weight reached script - Ramp down (5)',
      ]);
      const { brew, flow } = driver.result();
      expect(brew.brew_time).toBe(37);
      expect(brew.brew_beverage_quantity).toBe(35.9);
      expect(inNumbers(flow)).toEqual({
        readAt: [379, 1807318647],
        weightTime: [379, 1767848.22],
        weight: [379, 1543085.4],
        weightBefore: [379, 1534808.4],
        smoothed: [379, 1523543],
        raw: [379, 1543085.4],
        flow: [379, 85439.872],
        flowPerSecond: [372, 82085.538],
        pressureTime: [76, 71184.98],
        pressure: [76, 25764],
        temperatureTime: [76, 71184.98],
        temperature: [76, 271240.2],
        predictedFlow: [378, 84217.99],
      });
    });

    it('is stopped once at the weight when no script is chosen for it', async () => {
      await start(new XeniaStub({ grams: 34 }));
      await driver.play(stopAtWeight);

      expect(received()).toEqual([
        [0, runScript(3)],
        [32968, STOP_SCRIPT],
      ]);
      expect(phase()).toBe('done');
      expect(note().at(-1)).toBe(`32: ${STOPPED_AT_WEIGHT}`);
    });

    it('is stopped earlier by its lag with "Brew by weight"', async () => {
      await start(new XeniaStub({ grams: 34, brewByWeight: true }));
      await driver.play(stopAtWeight);
      expect(received()[1]).toEqual([31859, STOP_SCRIPT]);
    });

    it('ends the recording with its stop when the setting is off', async () => {
      const machine = new XeniaStub({ grams: 34 });
      await start(machine, { settings: {} });
      await driver.play(stopAtWeight);
      const { length } = machine.asked;
      await driver.wait(3000);

      expect(commands()).toEqual([runScript(3), STOP_SCRIPT]);
      expect(phase()).toBe('done');
      expect(machine.asked.length).toBe(length);
    });

    it('is stopped once with "Done", and asked no more', async () => {
      const machine = new XeniaStub({ grams: 34 });
      await start(machine);
      await driver.play(stopAtWeight, { to: 20_000 });
      await driver.press('finish');
      const { length } = machine.asked;
      await driver.wait(3000);

      expect(commands()).toEqual([runScript(3), STOP_SCRIPT]);
      expect(note()).toEqual([
        '0: Start script - Bloom (3)',
        `20: ${STOPPED_BY_HAND}`,
      ]);
      expect(machine.asked.length).toBe(length);
      expect(driver.result().messages).toEqual([]);
    });

    itKnownWrong(
      'is asked no more after "Done" while the coffee still drips',
      'its pressure and temperature go on into the finished brew',
      async () => {
        await start(new XeniaStub({ grams: 34 }));
        await driver.play(stopAtWeight, { to: 34_500 });
        expect(commands().at(-1)).withContext('dripping').toBe(STOP_SCRIPT);
        await driver.press('finish');
        const before = readings();
        await driver.wait(2000);
        expect(readings()).toBe(before);
      },
    );

    it('is stopped when the coffee stops flowing before the target', async () => {
      await start(new XeniaStub({ grams: 60 }));
      await driver.play(gap);
      await driver.wait(2000);
      expect(commands()).toEqual([runScript(3), STOP_SCRIPT]);
      expect(phase()).toBe('done');
    });

    it('is only read without a script for the start, and stopped with "Done"', async () => {
      const machine = new XeniaStub({
        start: 0,
        firstDrip: 4,
        atWeight: 5,
        grams: 34,
      });
      await start(machine);
      await driver.play(stopAtWeight, { to: 36_000 });
      expect(received()).toEqual([]);
      expect(note()).toEqual(['']);
      expect(readings()).toBe(73);

      await driver.press('finish');
      expect(commands()).toEqual([STOP_SCRIPT]);
    });

    it('is sent nothing by "Resume"', async () => {
      await start(new XeniaStub());
      await driver.wait(5000);
      await driver.press('finish');
      await driver.press('resume');
      await driver.wait(3000);
      expect(commands()).toEqual([runScript(3), STOP_SCRIPT]);
    });

    itKnownWrong(
      'is read on after "Resume"',
      'its pressure and temperature are missing from then on',
      async () => {
        await start(new XeniaStub());
        await driver.wait(5000);
        await driver.press('finish');
        const before = readings();
        await driver.press('resume');
        await driver.wait(2000);
        expect(readings()).toBeGreaterThan(before);
      },
    );

    it('brews twice, each time with its scripts', async () => {
      const machine = new XeniaStub({ firstDrip: 4, grams: 34 });
      const scale = new RecordedScale();
      await start(machine, { scale });
      await driver.play(stopAtWeight);
      const first = driver.result();
      scale.put({ brew: 0 });
      await driver.press('reset');
      await driver.press('start');
      await driver.play(stopAtWeight);

      const second = driver.result();
      expect(second.toMachine.slice(-3)).toEqual([...first.toMachine]);
      expect(second.brew.note).toBe(
        [first.brew.note, first.brew.note].join('\r\n'),
      );
      expect(inNumbers(second.flow).pressure).toEqual(
        inNumbers(first.flow).pressure,
      );
    });

    describe('that does not answer', () => {
      const EXECUTE = '/api/v2/scripts/execute';
      const STOP = '/api/v2/scripts/stop';

      it('is told a second time to start, and the brew says so each time', async () => {
        unseen = Array<string>(2).fill(
          'XeniaDevice: Error in startScript(): TypeError: Failed to fetch',
        );
        const machine = new XeniaStub();
        machine.silent.add(EXECUTE);
        await start(machine);
        await driver.wait(5000);

        expect(commands()).toEqual([runScript(3), runScript(3)]);
        expect(driver.result().messages).toEqual([
          `${TEXT}.SCRIPT_START_FAILED`,
          `${TEXT}.SCRIPT_START_RETRY`,
          `${TEXT}.SCRIPT_START_FAILED`,
        ]);
        // The note tells of each try, whatever became of it.
        expect(note()).toEqual([
          '0: Start script - Bloom (3)',
          '2: Start script - again - Bloom (3)',
        ]);
        expect(phase()).toBe('running');
      });

      it('gives no values meanwhile, and the brew goes on', async () => {
        const machine = new XeniaStub();
        await start(machine, { scale: undefined });
        await driver.wait(3000);
        const before = readings();
        machine.silent.add(OVERVIEW);
        await driver.wait(2000);
        expect(readings()).toBe(before);
        machine.silent.delete(OVERVIEW);
        await driver.wait(2000);
        expect(readings()).toBe(before + 4);
        expect(driver.result().messages).toEqual([]);
        unseen = Array.from({ length: 4 }, () => [
          'XeniaDevice: Error in getOverview(): TypeError: Failed to fetch',
          'XeniaDevice: Error in fetchPressureAndTemperature(): TypeError: Failed to fetch',
        ]).flat();
      });

      for (const { moment, chosen, line } of [
        {
          moment: 'at the first drip',
          chosen: { firstDrip: 4 },
          line: /^\d+: First drip script - Long pull \(4\)$/,
        },
        {
          moment: 'at the weight',
          chosen: { atWeight: 5, grams: 34 },
          line: /^\d+: Weight reached script - Ramp down \(5\)$/,
        },
      ]) {
        it(`runs no script ${moment}, and the brew says so but notes it as run`, async () => {
          unseen = [
            'XeniaDevice: Error in startScript(): TypeError: Failed to fetch',
          ];
          const machine = new XeniaStub(chosen);
          await start(machine);
          await driver.wait(3000);
          machine.silent.add(EXECUTE);
          await driver.play(stopAtWeight);
          expect(driver.result().messages).toEqual([
            `${TEXT}.SCRIPT_START_FAILED`,
          ]);
          expect(note()[1]).toMatch(line);
        });
      }

      it('is not stopped, and the brew says so', async () => {
        unseen = [
          'XeniaDevice: Error in stopScript(): TypeError: Failed to fetch',
        ];
        const machine = new XeniaStub();
        await start(machine);
        await driver.wait(5000);
        machine.silent.add(STOP);
        await driver.press('finish');
        expect(driver.result().messages).toEqual([
          `${TEXT}.SCRIPT_STOP_FAILED`,
        ]);
        expect(note().at(-1)).toBe(`5: ${STOPPED_BY_HAND}`);
      });

      itKnownWrong(
        'answers a stop with an error, and the brew says so',
        'an error answer counts as a stop that worked',
        async () => {
          const machine = new XeniaStub();
          await start(machine);
          await driver.wait(5000);
          machine.failing.add(STOP);
          await driver.press('finish');
          expect(driver.result().messages).toEqual([
            `${TEXT}.SCRIPT_STOP_FAILED`,
          ]);
        },
      );

      it('keeps its scripts to itself, and the form opens all the same', async () => {
        unseen = [
          'XeniaDevice: Error in getScripts(): TypeError: Failed to fetch',
        ];
        const machine = new XeniaStub({ start: 2 });
        machine.silent.add(SCRIPTS);
        await start(machine);
        expect(driver.result().messages).toEqual([
          `${TEXT}.SCRIPTS_COULD_NOT_BE_LOADED`,
        ]);
        expect(commands()).toEqual([runScript(2)]);
        expect(note()).toEqual([
          `0: Start script - ${TEXT}.SCRIPT_LIST_GENERAL_2 (2)`,
        ]);
      });

      it('is no machine of the brew when it is away on opening', async () => {
        unseen = [
          'XeniaDevice: Error in getOverview(): TypeError: Failed to fetch',
          'XeniaDevice: Error in deviceConnected(): TypeError: Failed to fetch',
        ];
        const machine = new XeniaStub();
        machine.silent.add(OVERVIEW);
        await start(machine);
        await driver.wait(3000);
        expect(driver.result().messages).toEqual([
          `${TEXT}.ERROR_CONNECTION_COULD_NOT_BE_ESTABLISHED`,
        ]);
        expect(commands()).toEqual([]);
      });
    });

    describe('without a script the brew before had chosen', () => {
      const scripts = { 3: 'Bloom', 4: 'Long pull', 5: 'Ramp down' };
      const chosen = { start: 3, firstDrip: 4, atWeight: 5, grams: 34 };
      const missing = `${TEXT}.ERROR_NOT_ALL_SCRIPTS_FOUND`;
      const without = (id: keyof typeof scripts) => {
        const left: Record<number, string> = { ...scripts };
        delete left[id];
        return new XeniaStub({ ...chosen, scripts: left });
      };

      it('is started by nobody when that of the start is gone', async () => {
        await start(without(3));
        await driver.play(stopAtWeight, { to: 36_000 });
        expect(driver.result().messages).toEqual([missing]);
        expect(commands()).toEqual([]);
      });

      it('runs nothing at the first drip when that is gone', async () => {
        await start(without(4));
        await driver.play(stopAtWeight);
        expect(driver.result().messages).toEqual([missing]);
        expect(commands()).toEqual([runScript(3), runScript(5)]);
      });

      it('is stopped at the weight when that for it is gone', async () => {
        await start(without(5));
        await driver.play(stopAtWeight);
        expect(driver.result().messages).toEqual([missing]);
        expect(commands()).toEqual([runScript(3), runScript(4), STOP_SCRIPT]);
      });
    });

    itKnownWrong(
      'is asked for nothing more when the form is left before it has answered',
      'the brew goes on with its scripts, sets the scale back and listens to it for ever',
      async () => {
        unseen = jasmine.arrayContaining(['flowChange', 'Bluetooth']);
        const machine = new XeniaStub();
        machine.answersAfter = 5000;
        await open(machine, { unanswered: true, dose: undefined });
        await driver.leave();
        await driver.wait(15_000);
        expect(machine.asked.map(({ command }) => command)).toEqual([OVERVIEW]);
      },
    );

    itKnownWrong(
      'stays stopped after a "Done" within two seconds of the start',
      'the look after two seconds finds no script running and starts it again',
      async () => {
        await start(new XeniaStub());
        await driver.wait(1000);
        await driver.press('finish');
        await driver.wait(3000);
        expect(commands()).toEqual([runScript(3), STOP_SCRIPT]);
      },
    );

    itKnownWrong(
      'is not started again once the form is left',
      'the look after two seconds comes all the same and starts a script that does not run',
      async () => {
        const machine = new XeniaStub();
        machine.ignoresScripts = true;
        await start(machine);
        await driver.wait(1000);
        await driver.leave();
        await driver.wait(3000);
        expect(commands()).toEqual([runScript(3)]);
      },
    );

    itKnownWrong(
      'is asked for nothing once the form is left within two seconds of the start',
      'the looks after two and two and a half seconds come all the same',
      async () => {
        const machine = new XeniaStub();
        await start(machine);
        await driver.wait(1000);
        await driver.leave();
        const { length } = machine.asked;
        await driver.wait(5000);
        expect(machine.asked.length).toBe(length);
      },
    );

    itKnownWrong(
      'adds nothing to a finished brew with an answer that comes late',
      'its values are added whenever they come',
      async () => {
        const machine = new XeniaStub();
        await start(machine);
        await driver.wait(5000);
        machine.answersAfter = 300;
        await driver.wait(500);
        await driver.press('finish');
        const before = readings();
        await driver.wait(2000);
        expect(readings()).toBe(before);
      },
    );

    it('is left alone, and not stopped, when the form is left in the middle of a shot', async () => {
      const machine = new XeniaStub({ firstDrip: 4, grams: 34 });
      await start(machine);
      await driver.play(stopAtWeight, { to: 20_000 });
      await driver.leave();
      const left = driver.result();
      const { length } = machine.asked;
      expect(commands()).toEqual([runScript(3), runScript(4)]);

      await driver.play(stopAtWeight, { from: 20_000 });
      await driver.wait(5000);
      expect(driver.result()).toEqual(left);
      expect(machine.asked.length).toBe(length);
      expect(driver.running()).toEqual([]);
    });
  });
});
