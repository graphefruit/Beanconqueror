import { Settings } from '../../classes/settings/settings';
import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { ISettings } from '../../interfaces/settings/iSettings';
import { madeWith } from '../../test-utils/brew-form-data';
import { itKnownWrong } from '../../test-utils/known-wrong';
import { inNumbers } from './brew-in-numbers';
import { BrewSessionDriver, ENDS_WHEN_DRY } from './brew-session-driver';
import { aMeticulous, MachineStub, SanremoStub } from './machine-stubs';
import { Move2Stub } from './move2-stub';
import { RecordedScale } from './recorded-devices';
import gap from './recordings/gap.json';
import stopAtWeight from './recordings/stop-at-weight.json';
import { importedMachineStub } from './silent-machine-stubs';
import { useBrewSession } from './use-brew-session';
import {
  chooseStartScript,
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
 * network. What comes of one that does not answer or answers with an error is
 * in xenia-errors.characterization.spec.ts, and how the requests look for each
 * version of its API in xeniaDevice.spec.ts.
 */
describe('Brew session', () => {
  let driver: BrewSessionDriver;
  const {
    test,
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

    for (const [when, brew_milliseconds, ms] of [
      ['the next second', false, 3000],
      ['the next tick where the clock counts milliseconds', true, 2600],
    ] as const) {
      it(`shows the temperature that the machine is set to in its field with ${when}`, async () => {
        const machine = new XeniaStub({ celsius: 93.4 });
        const settings = { brew_milliseconds };
        await startEspresso({ machine, scale: undefined, settings });
        await driver.wait(2400);
        expect(await driver.shown('temperature')).toBe('0');
        await driver.wait(ms - 2400);
        expect(await driver.shown('temperature')).toBe('93.4');
      });
    }

    test('keeps the temperature of the brew when the machine is set to less than 70 degrees', async () => {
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

    it('runs the script for the first drip no second time when that is taken back', async () => {
      await startEspresso({ machine: new XeniaStub({ firstDrip: 4 }) });
      await driver.play(stopAtWeight, { to: 12_000 });
      expect(commands()).toEqual([runScript(3), runScript(4)]);
      await driver.enterTime('firstDrip', 0);
      await driver.play(stopAtWeight, { from: 12_000, to: 15_000 });

      expect(driver.result().brew.coffee_first_drip_time).toBe(12);
      expect(commands()).toEqual([runScript(3), runScript(4)]);
    });

    test('runs no script for the first drip once it was told to stop, also when the brew goes on', async () => {
      await startEspresso({ machine: new XeniaStub({ firstDrip: 4 }) });
      await driver.play(stopAtWeight, { to: 4000 });
      await driver.press('finish');
      await driver.press('resume');
      await driver.play(stopAtWeight, { from: 4000, to: 20_000 });
      expect(driver.result().brew.coffee_first_drip_time).toBe(7);
      expect(commands()).toEqual([runScript(3), STOP_SCRIPT]);
    });

    it('is started by none of its scripts after a stop when another method was chosen before the brew goes on', async () => {
      await startEspresso({
        machine: new XeniaStub({ firstDrip: 4, atWeight: 5, grams: 34 }),
        otherMethod: {},
      });
      await driver.play(stopAtWeight, { to: 4000 });
      await driver.press('finish');
      await driver.changeMethod();
      await driver.changeMethod();
      await driver.press('resume');
      await driver.play(stopAtWeight, { from: 4000, to: 36_000 });
      expect(driver.result().brew.coffee_first_drip_time).toBe(7);
      expect(commands()).toEqual([runScript(3), STOP_SCRIPT, STOP_SCRIPT]);
    });

    // It says when it dripped, and is no moment to start anything.
    describe('when the time of the first drip is entered', () => {
      beforeEach(() =>
        openEspresso({
          machine: new XeniaStub({ firstDrip: 4 }),
          scale: undefined,
        }),
      );
      const start = async () => {
        await driver.press('start');
        await driver.wait(6000);
      };

      it('corrects the time and does not run the script of its button once more', async () => {
        await start();
        await driver.press('drip');
        await driver.enterTime('firstDrip', 5);

        expect(commands()).toEqual([runScript(3), runScript(4)]);
        expect(driver.result().brew.coffee_first_drip_time).toBe(5);
        expect(note()).toEqual([
          '0: Start script - Bloom (3)',
          '6: First drip script - Long pull (4)',
        ]);
      });

      it('runs no script once the brew is over', async () => {
        await start();
        await driver.press('finish');
        await driver.enterTime('firstDrip', 5);

        expect(commands()).toEqual([runScript(3), STOP_SCRIPT]);
        expect(driver.result().brew.coffee_first_drip_time).toBe(5);
      });

      it('runs no script and notes none without a brew', async () => {
        await driver.enterTime('firstDrip', 8);

        expect(commands()).toEqual([]);
        expect(driver.result().brew.coffee_first_drip_time).toBe(8);
        expect(note()).toEqual([]);
      });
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

    test('is stopped once at the weight when no script is chosen for it', async () => {
      await startEspresso({ machine: new XeniaStub({ grams: 34 }) });
      await driver.play(stopAtWeight);

      expect(received()).toEqual([
        [0, runScript(3)],
        [32968, STOP_SCRIPT],
      ]);
      expect(phase()).toBe('done');
      expect(note().at(-1)).toBe(`32: ${STOPPED_AT_WEIGHT}`);
    });

    test('is stopped earlier by its lag with "Brew by weight"', async () => {
      await startEspresso({
        machine: new XeniaStub({ grams: 34, brewByWeight: true }),
      });
      await driver.play(stopAtWeight);
      expect(received()[1]).toEqual([31859, STOP_SCRIPT]);
    });

    it('is stopped at the weight it began with when another one is typed in the middle of its shot, also once the scale has come back', async () => {
      const scale = new RecordedScale();
      await startEspresso({ machine: new XeniaStub({ grams: 34 }), scale });
      await driver.play(stopAtWeight, { to: 20_000 });
      await driver.enter('stopWeightOfXenia', '3');
      await driver.disconnectScale();
      await driver.wait(1000);
      await driver.connectScale(scale.connectedAgain());
      await driver.play(stopAtWeight, { from: 21_000 });
      expect(received()).toEqual([
        [0, runScript(3)],
        [32968, STOP_SCRIPT],
      ]);
    });

    it('is not stopped at once when a weight is entered during the shot', async () => {
      await startEspresso({ machine: new XeniaStub() });
      await driver.play(stopAtWeight, { to: 10_000 });
      await driver.enter('stopWeightOfXenia', '34');
      await driver.play(stopAtWeight, { from: 10_000, to: 11_000 });
      expect(commands()).toEqual([runScript(3)]);
    });

    test('ends the recording with its stop when the setting is off', async () => {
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

      test('is stopped no second time', () =>
        expect(received()).toEqual([
          [0, runScript(3)],
          [32968, STOP_SCRIPT],
        ]));

      test('is asked no more', async () => {
        const { length } = machine.asked;
        await driver.wait(2000);
        expect(machine.asked.length).toBe(length);
      });
    });

    describe('that is stopped at once, as nobody tared the cup', () => {
      const startWithCup = async (chosen: { firstDrip?: number }) => {
        const scale = new RecordedScale();
        await openEspresso({
          machine: new XeniaStub({ grams: 34, ...chosen }),
          scale,
          settings: {
            ...ENDS_WHEN_DRY,
            bluetooth_scale_tare_on_start_timer: false,
          },
        });
        scale.put({ vessel: 40 });
        await driver.press('start');
        await driver.wait(3000);
      };

      test('gets the start and then the stop', async () => {
        await startWithCup({});
        expect(received().slice(0, 2)).toEqual([
          [0, runScript(3)],
          [200, STOP_SCRIPT],
        ]);
      });

      test('is not started again after two seconds', async () => {
        await startWithCup({});
        expect(commands()).toEqual([runScript(3), STOP_SCRIPT]);
      });

      test('runs no script for the first drip afterwards, which the cup is as well', async () => {
        await startWithCup({ firstDrip: 4 });
        expect(commands()).not.toContain(runScript(4));
      });
    });

    test('is stopped when the coffee stops flowing before the target', async () => {
      await startEspresso({ machine: new XeniaStub({ grams: 60 }) });
      await driver.play(gap);
      await driver.wait(2000);
      expect(commands()).toEqual([runScript(3), STOP_SCRIPT]);
      expect(phase()).toBe('done');
    });

    test('is only read without a script for the start, and stopped with "Done"', async () => {
      const machine = new XeniaStub({
        start: 0,
        firstDrip: 4,
        atWeight: 5,
        grams: 34,
      });
      await startEspresso({ machine });
      await driver.play(stopAtWeight, { to: 36_000 });
      expect(received()).toEqual([]);
      expect(note()).toEqual([]);
      expect(pressures().length).toBe(73);

      await driver.press('finish');
      expect(commands()).toEqual([STOP_SCRIPT]);
    });

    it('is read no more once another method is chosen in the middle of its shot', async () => {
      const machine = new XeniaStub();
      await startEspresso({ machine, otherMethod: {} });
      await driver.wait(5000);
      await driver.changeMethod();
      const { length } = machine.asked;
      await driver.wait(2000);
      expect(machine.asked.length).toBe(length);
    });

    describe('in its note', () => {
      /** Writes the note, brews for seven seconds, and saves. */
      const brewAndSave = async (settings: Partial<ISettings> = {}) => {
        await openEspresso({
          machine: new XeniaStub({ firstDrip: 4 }),
          scale: undefined,
          settings,
        });
        if (settings.manage_parameters?.note !== false) {
          await driver.enter('note', 'Sweet');
        }
        await driver.press('start');
        await driver.wait(6050);
        await driver.press('drip');
        await driver.wait(1000);
        await driver.press('finish');
      };
      const savedNote = async () => {
        await driver.press('save');
        return driver.result().brews.map(({ brew }) => brew.note);
      };

      it('is told below what was written, once the brew is saved', async () => {
        await brewAndSave();
        expect(await driver.shown('note')).toBe('Sweet');
        expect(driver.result().brew.note).toBe('Sweet');
        expect(await savedNote()).toEqual([
          [
            'Sweet',
            '0: Start script - Bloom (3)',
            '6: First drip script - Long pull (4)',
            `7: ${STOPPED_BY_HAND}`,
          ].join('\r\n'),
        ]);
      });

      it('is told with milliseconds where the app shows them', async () => {
        await brewAndSave({ brew_milliseconds: true });
        expect(note()).toEqual([
          '0.000: Start script - Bloom (3)',
          '6.050: First drip script - Long pull (4)',
          `7.050: ${STOPPED_BY_HAND}`,
        ]);
      });

      it('is told of the shot that is saved alone, not of one before a reset', async () => {
        await brewAndSave();
        await driver.press('reset');
        expect(note()).toEqual([]);
        await driver.press('start');
        await driver.wait(2000);
        await driver.press('finish');
        expect(await savedNote()).toEqual([
          `Sweet\r\n0: Start script - Bloom (3)\r\n2: ${STOPPED_BY_HAND}`,
        ]);
      });

      it('is told nothing where the form has no note', async () => {
        const manage_parameters = new Settings().manage_parameters;
        manage_parameters.note = false;
        await brewAndSave({ manage_parameters });
        expect(note().length).toBe(3);
        expect(await savedNote()).toEqual(['']);
      });
    });

    test('is sent nothing by "Resume"', async () => {
      await startEspresso({ machine: new XeniaStub() });
      await driver.wait(5000);
      await driver.press('finish');
      await driver.press('resume');
      await driver.wait(3000);
      expect(commands()).toEqual([runScript(3), STOP_SCRIPT]);
    });

    test('is read on after "Resume", twice a second and with no other question', async () => {
      const machine = new XeniaStub();
      await startEspresso({ machine });
      await driver.wait(5200);
      await driver.press('finish');
      const { length } = pressures();
      machine.asked.length = 0;
      const tapped = Date.now();
      await driver.press('resume');
      await driver.wait(3000);
      expect(asked(machine, tapped)).toEqual(
        [0, 500, 1000, 1500, 2000, 2500, 3000].map((ms) => [ms, OVERVIEW]),
      );
      expect(pressures().length).toBe(length + 7);

      await driver.press('finish');
      await driver.wait(2000);
      expect(machine.asked.length).toBe(7);
    });

    test('brews twice, each time with its scripts', async () => {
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
      expect(second.machineNotes).toEqual(first.machineNotes);
      expect(second.machineNotes.length).toBe(3);
      expect(inNumbers(second.flow).pressure).toEqual(
        inNumbers(first.flow).pressure,
      );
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

    describe('that the method of a stored brew has by now', () => {
      const edit = (made?: MachineStub) =>
        driver.open({
          mode: 'edit',
          style: PREPARATION_STYLE_TYPE.ESPRESSO,
          machine: new XeniaStub(),
          scale: new RecordedScale(),
          stored: made && {
            preparationDeviceBrew: madeWith(made).preparationDeviceBrew,
          },
        });
      const recordAnew = async () => {
        await driver.press('reset');
        await driver.press('start');
        await driver.play(stopAtWeight, { to: 34_000 });
      };

      // The form shows the settings of the brew as those of the Xenia, and changes them there.
      for (const [name, other] of [
        ['a Sanremo YOU', () => new SanremoStub()],
        ['a Meticulous', () => aMeticulous()],
        ['a Move 2', () => new Move2Stub()],
        ['a GaggiMate', () => importedMachineStub('GAGGIMATE')],
      ] as const) {
        it(`runs what is chosen for it there, though the brew was made with ${name}`, async () => {
          await edit(other());
          await chooseStartScript(driver, 3);
          await driver.enter('stopWeightOfXenia', '34');
          await recordAnew();

          expect(received()).toEqual([
            [0, runScript(3)],
            [32968, STOP_SCRIPT],
          ]);
          expect(pressures().slice(0, 7)).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3]);
        });
      }

      it('is what a brew is stored with once it was recorded anew on it', async () => {
        await edit(new SanremoStub());
        await chooseStartScript(driver, 3);
        await driver.enter('stopWeightOfXenia', '34');
        await recordAnew();
        await driver.press('save');

        const [{ brew }] = driver.result().brews;
        expect({ ...brew.preparationDeviceBrew }).toEqual({
          type: PreparationDeviceType.XENIA,
          params: {
            scriptStartId: 3,
            scriptAtFirstDripId: 0,
            scriptAtWeightReachedId: 0,
            scriptAtWeightReachedNumber: 34,
            residualLagTime: 0,
          },
        });
      });

      it('is none of a brew that is stored as it was made', async () => {
        await edit(new SanremoStub());
        await driver.press('save');
        const [{ brew }] = driver.result().brews;
        expect(brew.preparationDeviceBrew.type).toBe(
          PreparationDeviceType.SANREMO_YOU,
        );
      });

      it('is neither started nor read by one that was made without a machine', async () => {
        await edit();
        await recordAnew();

        expect(commands()).toEqual([]);
        expect(pressures()).toEqual([]);
        expect(driver.result().flow.weight.length).toBeGreaterThan(300);
      });
    });

    test('is asked for nothing more when the form is left before it has answered', async () => {
      const machine = new XeniaStub();
      machine.answersAfter = 5000;
      await openEspresso({ machine, unanswered: true, dose: undefined });
      await driver.leave();
      await driver.wait(15_000);
      expect(machine.asked.map(({ command }) => command)).toEqual([OVERVIEW]);
    });

    for (const [then, goesOn] of [
      ['', () => driver.wait(0)],
      [', though the brew goes on', () => driver.press('resume')],
      [', though the brew was reset', () => driver.press('reset')],
    ] as const) {
      test(`stays stopped after a "Done" within two seconds of the start${then}`, async () => {
        await startEspresso({ machine: new XeniaStub(), scale: undefined });
        await driver.wait(1000);
        await driver.press('finish');
        await goesOn();
        await driver.wait(3000);
        expect(commands()).toEqual([runScript(3), STOP_SCRIPT]);
      });
    }

    test('is not started again once the form is left', async () => {
      const machine = new XeniaStub();
      machine.ignoresScripts = true;
      await startEspresso({ machine });
      await driver.wait(1000);
      await driver.leave();
      await driver.wait(3000);
      expect(commands()).toEqual([runScript(3)]);
    });

    test('is not started again when its answer to the look comes only after the stop', async () => {
      const machine = new XeniaStub();
      machine.ignoresScripts = true;
      await startEspresso({ machine, scale: undefined });
      await driver.wait(1900);
      machine.answersAfter = 500;
      await driver.wait(300);
      await driver.press('finish');
      await driver.wait(3000);
      expect(commands()).toEqual([runScript(3), STOP_SCRIPT]);
    });

    test('is asked for nothing once the form is left within two seconds of the start', async () => {
      const machine = new XeniaStub();
      await startEspresso({ machine });
      await driver.wait(1000);
      await driver.leave();
      const { length } = machine.asked;
      await driver.wait(5000);
      expect(machine.asked.length).toBe(length);
    });

    test('adds nothing to a finished brew with an answer that comes late', async () => {
      const machine = new XeniaStub();
      await startEspresso({ machine });
      await driver.wait(5000);
      machine.answersAfter = 300;
      await driver.wait(500);
      await driver.press('finish');
      const before = pressures().length;
      await driver.wait(2000);
      expect(pressures().length).toBe(before);
    });

    test('is left alone, and not stopped, when the form is left in the middle of a shot', async () => {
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
