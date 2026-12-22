import { itKnownWrong } from '../../test-utils/known-wrong';
import { inNumbers } from './brew-in-numbers';
import { BrewSessionDriver } from './brew-session-driver';
import { RecordedScale } from './recorded-devices';
import gap from './recordings/gap.json';
import stopAtWeight from './recordings/stop-at-weight.json';
import { useBrewSession } from './use-brew-session';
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
const EXECUTE = '/api/v2/scripts/execute';
const STOP = '/api/v2/scripts/stop';
/** What is logged when a call of the driver reaches nobody. */
const away = (call: string) =>
  `XeniaDevice: Error in ${call}(): TypeError: Failed to fetch`;

/** What the app tells the machine during a shot, each with what comes of it. */
const ORDERS = [
  {
    order: 'the script for the first drip',
    chosen: { firstDrip: 4 },
    path: EXECUTE,
    call: 'startScript',
    failed: `${TEXT}.SCRIPT_START_FAILED`,
    note: 'First drip script - Long pull (4)',
    sent: runScript(4),
  },
  {
    order: 'the script for the weight',
    chosen: { atWeight: 5, grams: 34 },
    path: EXECUTE,
    call: 'startScript',
    failed: `${TEXT}.SCRIPT_START_FAILED`,
    note: 'Weight reached script - Ramp down (5)',
    sent: runScript(5),
  },
  {
    order: 'the stop at the weight',
    chosen: { grams: 34 },
    path: STOP,
    call: 'stopScript',
    failed: `${TEXT}.SCRIPT_STOP_FAILED`,
    note: STOPPED_AT_WEIGHT,
    sent: STOP_SCRIPT,
  },
  {
    order: 'the stop with "Done"',
    chosen: {},
    /** When "Done" is tapped. */
    done: 20_000,
    path: STOP,
    call: 'stopScript',
    failed: `${TEXT}.SCRIPT_STOP_FAILED`,
    note: STOPPED_BY_HAND,
    sent: STOP_SCRIPT,
  },
];

/**
 * Whole brews with a Xenia, from the taps in the form to the requests of the
 * network. How the requests look for each version of its API is in
 * xeniaDevice.spec.ts.
 */
describe('Brew session', () => {
  let driver: BrewSessionDriver;
  const {
    expectUnseen,
    openEspresso,
    startEspresso,
    phase,
    received,
    commands,
    pressures,
    temperatures,
  } = useBrewSession((own) => (driver = own));

  describe('a brew with a Xenia', () => {
    const note = () => driver.result().brew.note.split('\r\n');
    /** What the app asked the machine for since `asked` was emptied, with the time since then. */
    const asked = (machine: XeniaStub, since: number) =>
      machine.asked.map(({ at, command }) => [at - since, command]);

    it('is asked for its state and its scripts when the form opens, and for nothing more until the start', async () => {
      const machine = new XeniaStub();
      await openEspresso({ machine });
      await driver.wait(5000);
      expect(machine.asked.map(({ command }) => command)).toEqual([
        OVERVIEW,
        SCRIPTS,
      ]);
      expect(received()).toEqual([]);
    });

    it('runs the chosen script with a tap, and its values are read twice a second', async () => {
      const machine = new XeniaStub();
      await openEspresso({ machine, scale: undefined });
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
      const { brew, messages } = driver.result();
      expect(pressures()).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3]);
      expect(new Set(temperatures())).toEqual(new Set([92.7]));
      expect(brew.brew_temperature).toBe(93.4);
      expect(note()).toEqual(['0: Start script - Bloom (3)']);
      expect(messages).toEqual([]);
    });

    it('keeps the temperature of the brew when the machine is set to less than 70 degrees', async () => {
      await startEspresso({ machine: new XeniaStub({ celsius: 65 }) });
      await driver.wait(3000);
      expect(driver.result().brew.brew_temperature).toBe(0);
    });

    it('is told to run the script once more when it does not, but no third time', async () => {
      const machine = new XeniaStub();
      machine.ignoresScripts = true;
      await startEspresso({ machine });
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
      await startEspresso({ machine: new XeniaStub({ firstDrip: 4 }) });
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
      await startEspresso({
        machine: new XeniaStub({ firstDrip: 4 }),
        scale: undefined,
      });
      await driver.wait(6000);
      await driver.press('drip');
      await driver.wait(3000);
      expect(received()).toEqual([
        [0, runScript(3)],
        [6000, runScript(4)],
      ]);
    });

    describe('when the time of the first drip is entered without a shot', () => {
      beforeEach(async () => {
        await openEspresso({
          machine: new XeniaStub({ firstDrip: 4 }),
          scale: undefined,
        });
        await driver.enterFirstDrip(8);
      });

      it('leaves that time in the brew', () =>
        expect(driver.result().brew.coffee_first_drip_time).toBe(8));

      itKnownWrong(
        'runs no script',
        'every change of that time runs the one for the first drip, where there is no scale',
        () => expect(commands()).toEqual([]),
      );
    });

    it('runs the script for the weight once, and is recorded until the coffee is dry', async () => {
      await startEspresso({
        machine: new XeniaStub({ atWeight: 5, grams: 34 }),
      });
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
      await startEspresso({ machine: new XeniaStub({ grams: 34 }) });
      await driver.play(stopAtWeight);

      expect(received()).toEqual([
        [0, runScript(3)],
        [32968, STOP_SCRIPT],
      ]);
      expect(phase()).toBe('done');
      expect(note().at(-1)).toBe(`32: ${STOPPED_AT_WEIGHT}`);
    });

    it('is stopped earlier by its lag with "Brew by weight"', async () => {
      await startEspresso({
        machine: new XeniaStub({ grams: 34, brewByWeight: true }),
      });
      await driver.play(stopAtWeight);
      expect(received()[1]).toEqual([31859, STOP_SCRIPT]);
    });

    it('ends the recording with its stop when the setting is off', async () => {
      const machine = new XeniaStub({ grams: 34 });
      await startEspresso({ machine, settings: {} });
      await driver.play(stopAtWeight);
      const { length } = machine.asked;
      await driver.wait(3000);

      expect(commands()).toEqual([runScript(3), STOP_SCRIPT]);
      expect(phase()).toBe('done');
      expect(machine.asked.length).toBe(length);
    });

    it('is stopped once with "Done", and asked no more', async () => {
      const machine = new XeniaStub({ grams: 34 });
      await startEspresso({ machine });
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

    describe('when "Done" is tapped while the coffee still drips', () => {
      let machine: XeniaStub;

      beforeEach(async () => {
        machine = new XeniaStub({ grams: 34 });
        await startEspresso({ machine });
        await driver.play(stopAtWeight, { to: 34_500 });
        await driver.press('finish');
      });

      it('is stopped no second time', () =>
        expect(received()).toEqual([
          [0, runScript(3)],
          [32968, STOP_SCRIPT],
        ]));

      itKnownWrong(
        'is asked no more',
        'its pressure and temperature go on into the finished brew',
        async () => {
          const { length } = machine.asked;
          await driver.wait(2000);
          expect(machine.asked.length).toBe(length);
        },
      );
    });

    it('is stopped when the coffee stops flowing before the target', async () => {
      await startEspresso({ machine: new XeniaStub({ grams: 60 }) });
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
      await startEspresso({ machine });
      await driver.play(stopAtWeight, { to: 36_000 });
      expect(received()).toEqual([]);
      expect(note()).toEqual(['']);
      expect(pressures().length).toBe(73);

      await driver.press('finish');
      expect(commands()).toEqual([STOP_SCRIPT]);
    });

    it('is sent nothing by "Resume"', async () => {
      await startEspresso({ machine: new XeniaStub() });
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
        await startEspresso({ machine: new XeniaStub() });
        await driver.wait(5000);
        await driver.press('finish');
        const before = pressures().length;
        await driver.press('resume');
        await driver.wait(2000);
        expect(pressures().length).toBeGreaterThan(before);
      },
    );

    it('brews twice, each time with its scripts', async () => {
      const machine = new XeniaStub({ firstDrip: 4, grams: 34 });
      const scale = new RecordedScale();
      await startEspresso({ machine, scale });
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
      it('is told a second time to start, and the brew says so each time', async () => {
        expectUnseen([away('startScript'), away('startScript')]);
        const machine = new XeniaStub();
        machine.silent.add(EXECUTE);
        await startEspresso({ machine });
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

      it('is not started a second time when it is away for the look after two seconds', async () => {
        expectUnseen(
          jasmine.arrayWithExactContents([
            // The look, and the reading of the same moment.
            away('getOverview'),
            away('getOverview'),
            away('fetchPressureAndTemperature'),
          ]),
        );
        const machine = new XeniaStub();
        await startEspresso({ machine });
        await driver.wait(1900);
        machine.silent.add(OVERVIEW);
        await driver.wait(200);
        machine.silent.delete(OVERVIEW);
        await driver.wait(3000);
        expect(commands()).toEqual([runScript(3)]);
        expect(driver.result().messages).toEqual([]);
      });

      it('gives no values meanwhile, and the brew goes on', async () => {
        const machine = new XeniaStub();
        await startEspresso({ machine, scale: undefined });
        await driver.wait(3000);
        const before = pressures().length;
        machine.silent.add(OVERVIEW);
        await driver.wait(2000);
        expect(pressures().length).toBe(before);
        machine.silent.delete(OVERVIEW);
        await driver.wait(2000);
        expect(pressures().length).toBe(before + 4);
        expect(driver.result().messages).toEqual([]);
        expectUnseen(
          Array.from({ length: 4 }, () => [
            away('getOverview'),
            away('fetchPressureAndTemperature'),
          ]).flat(),
        );
      });

      itKnownWrong(
        'is stopped with "Done" after a stop at the weight that did not get through',
        'the stop counts as sent, so the tap sends none and says nothing',
        async () => {
          expectUnseen([away('stopScript')]);
          const machine = new XeniaStub({ grams: 34 });
          machine.silent.add(STOP);
          await startEspresso({ machine });
          await driver.play(stopAtWeight, { to: 33_500 });
          machine.silent.delete(STOP);
          await driver.press('finish');
          expect(commands()).toEqual([runScript(3), STOP_SCRIPT, STOP_SCRIPT]);
        },
      );

      it('keeps its scripts to itself, and the form opens all the same', async () => {
        expectUnseen([away('getScripts')]);
        const machine = new XeniaStub({ start: 2 });
        machine.silent.add(SCRIPTS);
        await startEspresso({ machine });
        expect(driver.result().messages).toEqual([
          `${TEXT}.SCRIPTS_COULD_NOT_BE_LOADED`,
        ]);
        expect(commands()).toEqual([runScript(2)]);
        expect(note()).toEqual([
          `0: Start script - ${TEXT}.SCRIPT_LIST_GENERAL_2 (2)`,
        ]);
      });

      it('is no machine of the brew when it is away on opening', async () => {
        expectUnseen([away('getOverview'), away('deviceConnected')]);
        const machine = new XeniaStub();
        machine.silent.add(OVERVIEW);
        await startEspresso({ machine });
        await driver.wait(3000);
        expect(driver.result().messages).toEqual([
          `${TEXT}.ERROR_CONNECTION_COULD_NOT_BE_ESTABLISHED`,
        ]);
        expect(commands()).toEqual([]);
      });
    });

    for (const { order, chosen, done, path, ...comes } of ORDERS) {
      /** A shot whose machine does not answer the order, or with an error. */
      const failAt = async (way: 'silent' | 'failing') => {
        const machine = new XeniaStub(chosen);
        await startEspresso({ machine });
        await driver.wait(3000);
        machine[way].add(path);
        // Not until nothing flows any more, which has a stop of its own.
        await driver.play(stopAtWeight, { to: done ?? 36_000 });
        if (done) {
          await driver.press('finish');
        }
      };

      it(`does not get ${order} when it is away, and the brew says so but notes it`, async () => {
        expectUnseen([away(comes.call)]);
        await failAt('silent');
        expect(commands()).toEqual([runScript(3), comes.sent]);
        expect(driver.result().messages).toEqual([comes.failed]);
        expect(note()[1]).toContain(comes.note);
      });

      describe(`that answers ${order} with an error`, () => {
        beforeEach(() => failAt('failing'));

        it('gets it no second time, and the brew notes it', () => {
          expect(commands()).toEqual([runScript(3), comes.sent]);
          expect(note()[1]).toContain(comes.note);
        });

        itKnownWrong(
          'makes the brew say so',
          'any answer counts as a yes',
          () => expect(driver.result().messages).toEqual([comes.failed]),
        );
      });
    }

    describe('that answers its start with an error', () => {
      beforeEach(async () => {
        const machine = new XeniaStub();
        machine.failing.add(EXECUTE);
        await startEspresso({ machine });
        await driver.wait(5000);
      });

      it('is told a second time to start, and the brew notes each try', () => {
        expect(commands()).toEqual([runScript(3), runScript(3)]);
        expect(note()).toEqual([
          '0: Start script - Bloom (3)',
          '2: Start script - again - Bloom (3)',
        ]);
      });

      itKnownWrong(
        'makes the brew say so each time',
        'any answer counts as a yes, so only the second try is told',
        () =>
          expect(driver.result().messages).toEqual([
            `${TEXT}.SCRIPT_START_FAILED`,
            `${TEXT}.SCRIPT_START_RETRY`,
            `${TEXT}.SCRIPT_START_FAILED`,
          ]),
      );
    });

    describe('that answers with an error when it is read', () => {
      itKnownWrong(
        'gives no values meanwhile',
        'each such answer counts as 0 bar and 0 degrees',
        async () => {
          const machine = new XeniaStub();
          await startEspresso({ machine, scale: undefined });
          await driver.wait(3000);
          const before = pressures().length;
          machine.failing.add(OVERVIEW);
          await driver.wait(2000);
          expect(pressures().length).toBe(before);
        },
      );

      itKnownWrong(
        'is not started a second time after two seconds',
        'an answer without its state counts as a script that does not run',
        async () => {
          const machine = new XeniaStub();
          await startEspresso({ machine });
          await driver.wait(1900);
          machine.failing.add(OVERVIEW);
          await driver.wait(2000);
          expect(commands()).toEqual([runScript(3)]);
        },
      );

      it('keeps its scripts to itself, and the form opens all the same', async () => {
        const machine = new XeniaStub({ start: 2 });
        machine.failing.add(SCRIPTS);
        await openEspresso({ machine });
        expect(driver.result().messages).toEqual([
          `${TEXT}.SCRIPTS_COULD_NOT_BE_LOADED`,
        ]);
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
        await startEspresso({ machine: without(3) });
        await driver.play(stopAtWeight, { to: 36_000 });
        expect(driver.result().messages).toEqual([missing]);
        expect(commands()).toEqual([]);
      });

      it('runs nothing at the first drip when that is gone', async () => {
        await startEspresso({ machine: without(4) });
        await driver.play(stopAtWeight);
        expect(driver.result().messages).toEqual([missing]);
        expect(commands()).toEqual([runScript(3), runScript(5)]);
      });

      it('is stopped at the weight when that for it is gone', async () => {
        await startEspresso({ machine: without(5) });
        await driver.play(stopAtWeight);
        expect(driver.result().messages).toEqual([missing]);
        expect(commands()).toEqual([runScript(3), runScript(4), STOP_SCRIPT]);
      });
    });

    itKnownWrong(
      'is asked for nothing more when the form is left before it has answered',
      'the brew goes on with its scripts, sets the scale back and listens to it for ever',
      async () => {
        expectUnseen(jasmine.arrayContaining(['flowChange', 'Bluetooth']));
        const machine = new XeniaStub();
        machine.answersAfter = 5000;
        await openEspresso({ machine, unanswered: true, dose: undefined });
        await driver.leave();
        await driver.wait(15_000);
        expect(machine.asked.map(({ command }) => command)).toEqual([OVERVIEW]);
      },
    );

    itKnownWrong(
      'stays stopped after a "Done" within two seconds of the start',
      'the look after two seconds finds no script running and starts it again',
      async () => {
        await startEspresso({ machine: new XeniaStub() });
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
        await startEspresso({ machine });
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
        await startEspresso({ machine });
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
        await startEspresso({ machine });
        await driver.wait(5000);
        machine.answersAfter = 300;
        await driver.wait(500);
        await driver.press('finish');
        const before = pressures().length;
        await driver.wait(2000);
        expect(pressures().length).toBe(before);
      },
    );

    it('is left alone, and not stopped, when the form is left in the middle of a shot', async () => {
      const machine = new XeniaStub({ firstDrip: 4, grams: 34 });
      await startEspresso({ machine });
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
