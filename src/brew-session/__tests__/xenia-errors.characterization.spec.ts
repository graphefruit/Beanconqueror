import { BrewSessionDriver } from './brew-session-driver';
import { INTERRUPTED } from './machine-stubs';
import stopAtWeight from './recordings/stop-at-weight.json';
import { useBrewSession } from './use-brew-session';
import {
  OVERVIEW,
  runScript,
  SCRIPTS,
  STOP_SCRIPT,
  XeniaStub,
} from './xenia-stub';

const TEXT = 'PREPARATION_DEVICE.TYPE_XENIA';
const EXECUTE = '/api/v2/scripts/execute';
const STOP = '/api/v2/scripts/stop';
/** What is logged when a call of the driver reaches nobody. */
const away = (call: string) =>
  `XeniaDevice: Error in ${call}(): TypeError: Failed to fetch`;
/** The same for an order that the machine answers with an error. */
const refused = (call: string) =>
  `XeniaDevice: Error in ${call}(): Error: The machine answers with status 500`;
/** The end of a line in the note about an order that the machine has not taken. */
const FAILED = ' - PREPARATION_DEVICE.NOTED_AS_FAILED';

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
    note: 'Stop script (Weight reached)',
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
    note: 'Stop script (Pause button)',
    sent: STOP_SCRIPT,
  },
];

/**
 * Whole brews with a Xenia that does not answer or answers with an error: what
 * it is told then, and what the brew says and notes. Those that go well are in
 * xenia-shot.characterization.spec.ts.
 */
describe('Brew session', () => {
  let driver: BrewSessionDriver;
  const {
    test,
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
    const note = () => driver.result().machineNotes;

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
        expect(note()).toEqual([
          `0: Start script - Bloom (3)${FAILED}`,
          `2: Start script - again - Bloom (3)${FAILED}`,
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

      it('is stopped with "Done" after a stop at the weight that did not get through', async () => {
        expectUnseen([away('stopScript')]);
        const machine = new XeniaStub({ grams: 34 });
        machine.silent.add(STOP);
        await startEspresso({ machine });
        await driver.play(stopAtWeight, { to: 33_500 });
        machine.silent.delete(STOP);
        await driver.press('finish');
        expect(commands()).toEqual([runScript(3), STOP_SCRIPT, STOP_SCRIPT]);
        expect(driver.result().messages).toEqual([
          `${TEXT}.SCRIPT_STOP_FAILED`,
        ]);
      });

      describe('the stop at the weight until after "Done"', () => {
        const failed = [`${TEXT}.SCRIPT_STOP_FAILED`];
        let machine: XeniaStub;
        let began: number;

        beforeEach(async () => {
          expectUnseen([away('stopScript')]);
          machine = new XeniaStub({ grams: 34 });
          await startEspresso({ machine });
          began = Date.now();
          await driver.play(stopAtWeight, { to: 30_000 });
          machine.answersAfter = 3000;
          machine.silent.add(STOP);
          await driver.play(stopAtWeight, { from: 30_000, to: 34_000 });
          await driver.press('finish');
          expect(driver.result().messages).toEqual([]);
        });
        /** It answers again once that has failed. */
        const comeBack = async () => {
          await driver.wait(began + 36_000 - Date.now());
          expect(driver.result().messages).toEqual(failed);
          machine.silent.delete(STOP);
          await driver.wait(3000);
        };

        it('is stopped once more by itself', async () => {
          await comeBack();
          expect(received().slice(1)).toEqual([
            [35_968, STOP_SCRIPT],
            [38_968, STOP_SCRIPT],
          ]);
          expect(driver.result().messages).toEqual(failed);
        });

        it('is stopped once more also after a reset, and the note of the next brew has nothing of it', async () => {
          await driver.press('reset');
          await comeBack();
          expect(commands()).toEqual([runScript(3), STOP_SCRIPT, STOP_SCRIPT]);
          machine.answersAfter = 0;
          await driver.press('start');
          expect(note()).toEqual(['0: Start script - Bloom (3)']);
        });
      });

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

    for (const [way, unseen] of [
      ['silent', [away('getScripts')]],
      ['failing', []],
    ] as const) {
      describe(`whose list of scripts did not load (${way})`, () => {
        beforeEach(async () => {
          expectUnseen(unseen);
          const machine = new XeniaStub({
            start: 3,
            firstDrip: 4,
            atWeight: 5,
            grams: 34,
          });
          machine[way].add(SCRIPTS);
          // In English, as the names of the scripts are in question.
          await openEspresso({ machine, voiceOver: true });
        });

        it('shows the script of the start, which nobody can name, by its number', () => {
          const choice = [...document.querySelectorAll('ion-select')].find(
            ({ label }) => label === 'Start script on start',
          );
          const shown = [...choice.querySelectorAll('ion-select-option')].find(
            ({ value }) => value === choice.value,
          );
          expect(choice.value).toBe(3);
          expect(shown?.textContent.trim()).toBe('Script 3');
        });

        it('runs every script that is chosen, and notes them by their numbers', async () => {
          await driver.press('start');
          await driver.play(stopAtWeight);
          expect(commands()).toEqual([
            runScript(3),
            runScript(4),
            runScript(5),
          ]);
          expect(note().map((line) => line.replace(/^\d+: /, ''))).toEqual([
            'Start script - Script 3 (3)',
            'First drip script - Script 4 (4)',
            'Weight reached script - Script 5 (5)',
          ]);
          expect(driver.result().messages).toEqual([
            `${TEXT}.SCRIPTS_COULD_NOT_BE_LOADED`,
          ]);
        });

        it('leaves them chosen for the next brew', async () => {
          await driver.press('start');
          await driver.wait(3000);
          await driver.press('finish');
          await driver.press('save');
          const [{ brew }] = driver.result().brews;
          expect(brew.preparationDeviceBrew.params).toEqual(
            jasmine.objectContaining({
              scriptStartId: 3,
              scriptAtFirstDripId: 4,
              scriptAtWeightReachedId: 5,
            }),
          );
        });
      });
    }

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

      it(`does not get ${order} when it is away, and the brew says so and notes it as failed`, async () => {
        expectUnseen([away(comes.call)]);
        await failAt('silent');
        expect(commands()).toEqual([runScript(3), comes.sent]);
        expect(driver.result().messages).toEqual([comes.failed]);
        expect(note()[0]).toBe('0: Start script - Bloom (3)');
        expect(note()[1]).toContain(comes.note);
        expect(note()[1]).toMatch(new RegExp(`${FAILED}$`));
      });

      describe(`that answers ${order} with an error`, () => {
        beforeEach(async () => {
          expectUnseen([refused(comes.call)]);
          await failAt('failing');
        });

        it('gets it no second time, and the brew notes it as failed', () => {
          expect(commands()).toEqual([runScript(3), comes.sent]);
          expect(note()[1]).toContain(comes.note);
          expect(note()[1]).toMatch(new RegExp(`${FAILED}$`));
        });

        it('makes the brew say so', () =>
          expect(driver.result().messages).toEqual([comes.failed]));
      });
    }

    it('is stopped with "Done" also after a stop at the weight that it has answered with an error', async () => {
      expectUnseen([refused('stopScript')]);
      const machine = new XeniaStub({ grams: 34 });
      machine.failing.add(STOP);
      await startEspresso({ machine });
      await driver.play(stopAtWeight, { to: 33_500 });
      expect(phase()).toBe('running');
      machine.failing.delete(STOP);
      await driver.press('finish');
      await driver.wait(3000);
      expect(commands()).toEqual([runScript(3), STOP_SCRIPT, STOP_SCRIPT]);
      expect(driver.result().messages).toEqual([`${TEXT}.SCRIPT_STOP_FAILED`]);
      expect(
        note()
          .slice(1)
          .map((line) => line.endsWith(FAILED)),
      ).toEqual([true, false]);
    });

    describe('that answers its start with an error', () => {
      beforeEach(async () => {
        expectUnseen([refused('startScript'), refused('startScript')]);
        const machine = new XeniaStub();
        machine.failing.add(EXECUTE);
        await startEspresso({ machine });
        await driver.wait(5000);
      });

      it('is told a second time to start, and the brew notes each try as failed', () => {
        expect(commands()).toEqual([runScript(3), runScript(3)]);
        expect(note()).toEqual([
          `0: Start script - Bloom (3)${FAILED}`,
          `2: Start script - again - Bloom (3)${FAILED}`,
        ]);
      });

      it('makes the brew say so each time', () =>
        expect(driver.result().messages).toEqual([
          `${TEXT}.SCRIPT_START_FAILED`,
          `${TEXT}.SCRIPT_START_RETRY`,
          `${TEXT}.SCRIPT_START_FAILED`,
        ]));
    });

    describe('that answers with an error when it is read', () => {
      test('gives no values meanwhile, and goes on with them after that', async () => {
        const machine = new XeniaStub();
        await startEspresso({ machine, scale: undefined });
        await driver.wait(3000);
        const { length } = pressures();
        machine.failing.add(OVERVIEW);
        await driver.wait(2000);
        expect({
          bar: pressures().slice(length),
          celsius: temperatures().slice(length),
        }).toEqual({ bar: [], celsius: [] });
        machine.failing.delete(OVERVIEW);
        await driver.wait(1000);
        expect(pressures().slice(length)).toEqual([5.5, 6]);
      });

      it('is said to be away once when that lasts longer than four seconds, and the brew runs on', async () => {
        const machine = new XeniaStub();
        await startEspresso({ machine });
        await driver.wait(3000);
        for (let away = 0; away < 2; away++) {
          machine.failing.add(OVERVIEW);
          await driver.wait(6000);
          machine.failing.delete(OVERVIEW);
          await driver.wait(2000);
        }
        expect(driver.result().messages).toEqual([INTERRUPTED]);
        expect(phase()).toBe('running');
      });

      it('is not started a second time after two seconds', async () => {
        const machine = new XeniaStub();
        await startEspresso({ machine });
        await driver.wait(1900);
        machine.failing.add(OVERVIEW);
        await driver.wait(2000);
        expect(commands()).toEqual([runScript(3)]);
        expect(driver.result().messages).toEqual([]);
      });

      it('keeps its scripts to itself, and the form opens all the same', async () => {
        const machine = new XeniaStub({ start: 2 });
        machine.failing.add(SCRIPTS);
        await openEspresso({ machine });
        expect(driver.result().messages).toEqual([
          `${TEXT}.SCRIPTS_COULD_NOT_BE_LOADED`,
        ]);
      });
    });
  });
});
