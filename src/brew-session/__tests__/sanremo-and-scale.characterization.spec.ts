import { SCALE_TIMER_COMMAND } from '../../classes/devices/bluetoothDevice';
import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { ISettings } from '../../interfaces/settings/iSettings';
import { BleScale } from './ble-scales';
import { BrewSessionDriver, ENDS_WHEN_DRY } from './brew-session-driver';
import {
  SanremoStub,
  SHOT_ENDED,
  SHOT_STARTED,
  START_P1,
  STOP_P1,
  stopOf,
} from './machine-stubs';
import { RecordedScale, SET_BACK } from './recorded-devices';
import fastShot from './recordings/fast-shot.json';
import lateStop from './recordings/late-stop.json';
import stopAtWeight from './recordings/stop-at-weight.json';
import { useBrewSession } from './use-brew-session';

/** Its scale needs so long for each command that a brew can begin while it is still set back. */
const SLOW_SCALE: Partial<ISettings> = {
  ...ENDS_WHEN_DRY,
  bluetooth_command_delay: 1500,
};
const MAY_IGNORE_WEIGHT: Partial<ISettings> = {
  ...ENDS_WHEN_DRY,
  bluetooth_scale_ignore_weight_button_active: true,
};

/**
 * Whole brews in which something happens at the machine and at the scale at the
 * same time. What each of the two does by itself is in the specs about them.
 */
describe('A Sanremo YOU and the scale of its brew', () => {
  let driver: BrewSessionDriver;
  let scale: RecordedScale;
  const {
    expectUnseen,
    test,
    openBaristaMode,
    openEspresso,
    startEspresso,
    awaitShot,
    phase,
    received,
    commands,
    pressures,
  } = useBrewSession((own) => (driver = own));

  beforeEach(() => {
    scale = new RecordedScale();
  });

  /** One that stops P1 at 36 g, in the form and in the barista mode. */
  const machineWithTarget = () =>
    new SanremoStub({ stopAtWeight: 36, stored: { stopAtWeightP1: 36 } });
  const scaleComesBack = () => driver.connectScale(scale.connectedAgain());
  const shots = () => driver.result().shots.map(({ brew }) => brew);

  describe('when the scale goes and comes back', () => {
    it('stop once at the weight, also when that happens between the tap and the shot', async () => {
      await startEspresso({ machine: machineWithTarget(), scale });
      await driver.disconnectScale();
      await driver.wait(1000);
      await scaleComesBack();
      await driver.play(stopAtWeight, { from: 1000 });

      expect(received()).toEqual([
        [0, START_P1],
        [33060, STOP_P1],
      ]);
      expect(driver.result().messages).toEqual([SHOT_STARTED, SHOT_ENDED]);
      expect(phase()).toBe('done');
      expect(driver.result().brew.brew_beverage_quantity).toBe(35.9);
    });

    for (const typed of ['3', '40']) {
      it(`stop at the weight the shot began with, though the field says ${typed} g by then`, async () => {
        await startEspresso({ machine: machineWithTarget(), scale });
        await driver.play(stopAtWeight, { to: 20_000 });
        await driver.enter('stopWeightOfSanremo', typed);
        await driver.disconnectScale();
        await driver.wait(1000);
        await scaleComesBack();
        await driver.play(stopAtWeight, { from: 21_000 });

        expect(received()).toEqual([
          [0, START_P1],
          [33060, STOP_P1],
        ]);
      });
    }

    it('stop at the weight the shot began with, also when the scale is there only by then', async () => {
      await startEspresso({ machine: machineWithTarget(), scale: undefined });
      await driver.wait(1000);
      await driver.enter('stopWeightOfSanremo', '3');
      await driver.connectScale(scale);
      await driver.play(stopAtWeight, { from: 1000 });

      expect(received()).toEqual([
        [0, START_P1],
        [33060, STOP_P1],
      ]);
    });

    test('go on waiting for the shot, with which the cup is tared', async () => {
      const machine = new SanremoStub({ mode: SanremoYOUMode.LISTENING });
      await awaitShot({ machine, scale });
      scale.put({ vessel: 250 });
      await driver.wait(1000);
      await driver.disconnectScale();
      await driver.wait(1000);
      await scaleComesBack();
      await driver.wait(1000);
      expect(phase()).toBe('waiting');

      machine.pressProgram(1);
      await driver.play(stopAtWeight);
      const { brew, toScale } = driver.result();
      expect(brew.brew_time).toBe(37);
      expect(brew.brew_beverage_quantity).toBe(35.9);
      expect(toScale).toEqual([...SET_BACK, 'START', 'TARE', 'STOP']);
      expect(commands()).toEqual([]);
    });

    test('send no third stop to a shot that runs on after two, until "Done"', async () => {
      expectUnseen([jasmine.stringContaining('Stop not confirmed')]);
      const machine = machineWithTarget();
      machine.ignoresStops = true;
      await startEspresso({ machine, scale });
      await driver.play(lateStop, { to: 49_800 });
      expect(commands()).toEqual([START_P1, STOP_P1, STOP_P1]);

      await driver.disconnectScale();
      await driver.wait(500);
      await scaleComesBack();
      await driver.play(lateStop, { from: 50_300, to: 51_500 });
      expect(commands().length).toBe(3);

      machine.ignoresStops = false;
      await driver.press('finish');
      await driver.wait(3000);
      expect(commands().length).toBe(4);
      expect(machine.brews).toBeFalse();
    });

    it('store a barista shot once whose coffee still drips after the stop', async () => {
      const machine = machineWithTarget();
      await openBaristaMode({ machine, scale });
      machine.pressProgram(1);
      await driver.play(stopAtWeight, { to: 34_000 });
      expect(commands()).toEqual([STOP_P1]);
      await driver.disconnectScale();
      await scaleComesBack();
      await driver.play(stopAtWeight, { from: 34_000 });
      await driver.wait(4000);

      expect(commands()).toEqual([STOP_P1]);
      expect(shots()).toEqual([
        jasmine.objectContaining({
          pressure_profile: 'P1',
          desired_beverage_quantity: 36,
          stopped_by_weight: true,
        }),
      ]);
    });

    /**
     * One recording in which P1 is begun by mistake, and P2 instead of it. P2
     * alone would be stopped later.
     */
    const withTwoPrograms = async (first: RecordedScale | undefined) => {
      const stored = { stopAtWeightP1: 30, stopAtWeightP2: 36 };
      const machine = new SanremoStub({ stored });
      await openBaristaMode({ machine, scale: first });
      machine.pressProgram(1);
      await driver.wait(500);
      machine.pressProgram(2);
      await driver.play(stopAtWeight, { to: 10_000 });
      return stored;
    };
    const expectAllOfTheFirst = async (stored: object) => {
      await driver.wait(4000);
      expect(received()).toEqual([[29788, stopOf(2)]]);
      expect(shots()).toEqual([
        jasmine.objectContaining({
          pressure_profile: 'P1',
          desired_beverage_quantity: 30,
          stopped_by_weight: true,
        }),
      ]);
      expect(driver.result().machine)
        .withContext('the most a lag can be')
        .toEqual({ ...stored, residualLagTimeP1: 2 });
    };

    it('stop, store and teach a barista shot by the program it began with, also when another one runs by then', async () => {
      const stored = await withTwoPrograms(scale);
      await driver.disconnectScale();
      await driver.wait(1000);
      await scaleComesBack();
      await driver.play(stopAtWeight, { from: 11_000 });
      await expectAllOfTheFirst(stored);
    });

    it('do so also when the scale is there only while the other one runs', async () => {
      const stored = await withTwoPrograms(undefined);
      await driver.connectScale(scale);
      await driver.play(stopAtWeight, { from: 10_000 });
      await expectAllOfTheFirst(stored);
    });

    it('weigh the barista shot after one that followed within a second and had no scale', async () => {
      const machine = machineWithTarget();
      await openBaristaMode({ machine, scale });
      machine.pressProgram(1);
      await driver.play(fastShot);
      await driver.wait(300);
      await driver.disconnectScale();
      machine.pressProgram(1);
      await driver.wait(10_000);
      machine.endShot();
      await driver.wait(3000);

      await scaleComesBack();
      scale.put({ brew: 0 });
      await driver.wait(300);
      machine.pressProgram(1);
      await driver.play(fastShot);
      await driver.wait(3000);

      expect(
        shots().map(({ brew_time, brew_beverage_quantity }) => [
          brew_time,
          brew_beverage_quantity,
        ]),
      ).toEqual([
        [10, 35.7],
        [9, 0],
        [10, 35.7],
      ]);
      expect(commands()).toEqual([STOP_P1, STOP_P1]);
    });
  });

  describe('when a start has to wait until the shot before has stopped for good', () => {
    let machine: SanremoStub;

    /** The next "Start" comes a second after "Done", and could go out another second later. */
    beforeEach(async () => {
      // As a real scale does, it still shows what a tare takes off for a moment.
      scale = new RecordedScale('scale', { tareTakes: 300 });
      machine = machineWithTarget();
      await startEspresso({ machine, scale });
      await driver.wait(5000);
      await driver.press('finish');
      await driver.press('reset');
      await driver.press('start');
    });

    const untilStarted = async () => {
      for (let ms = 0; machine.received.length < 3 && ms < 5000; ms += 100) {
        await driver.wait(100);
      }
    };
    /** The shot is weighed and stopped like any other one, to a reading of the scale. */
    const expectWholeShot = () => {
      expect(commands()).toEqual([START_P1, STOP_P1, START_P1, STOP_P1]);
      const [stoppedAfter] = received().at(-1);
      expect(stoppedAfter).toBeGreaterThan(33_000);
      expect(stoppedAfter).toBeLessThan(33_200);
      expect(phase()).toBe('done');
      expect(driver.result().brew.brew_beverage_quantity).toBe(35.9);
    };

    for (const [grams, ms] of [
      [2, 300],
      [250, 300],
      // It takes the first two weights of an espresso whatever they are.
      [250, 0],
    ] as const) {
      test(`begin the brew with that start, on a scale without the ${grams} g that were put on it ${ms} ms after the tap`, async () => {
        await driver.wait(ms);
        scale.put({ vessel: grams });
        await untilStarted();
        expect(driver.result().brew.brew_beverage_quantity)
          .withContext('before any coffee')
          .toBe(0);
        await driver.play(stopAtWeight);

        expectWholeShot();
        const { brew, flow, toScale } = driver.result();
        expect(toScale.slice(-3)).toEqual(['START', 'TARE', 'STOP']);
        expect(brew.coffee_first_drip_time).toBe(6);
        const beforeTheDrip = stopAtWeight.readings.findIndex(
          ([, shown]) => shown > 0,
        );
        expect(
          flow.weight
            .slice(0, beforeTheDrip)
            .filter(({ actual_weight }) => actual_weight !== 0),
        ).toEqual([]);
      });
    }

    test('begin it without a pause where the scale shows 0 g, which is told nothing then', async () => {
      await untilStarted();
      const [stop, start] = machine.received.slice(-2);
      expect(start.at - stop.at).toBe(2000);
      const { flow, toScale } = driver.result();
      expect(flow.weight.length)
        .withContext('weights since that start')
        .toBeLessThan(3);
      expect(toScale.slice(-2)).toEqual(['RESET', 'START']);

      await driver.play(stopAtWeight);
      expectWholeShot();
    });

    test('lose no coffee where the connection breaks by then, and is back only in the middle of the shot', async () => {
      expectUnseen([jasmine.stringContaining('Connection lost before')]);
      await driver.wait(300);
      machine.dropSocket();
      await untilStarted();
      await driver.play(stopAtWeight, { to: 8000 });
      machine.takeSockets();
      await driver.play(stopAtWeight, { from: 8000 });

      expectWholeShot();
      expect(driver.result().brew.brew_time).toBe(37);
      expect(pressures()[0]).withContext('its first report').toBe(9);
    });

    for (const [name, end] of [
      [
        'the button of the scale has ended the brew',
        () => scale.pressButton(SCALE_TIMER_COMMAND.STOP),
      ],
      ['the form is left', () => driver.leave()],
    ] as const) {
      it(`start nothing once ${name} while that is tared for it`, async () => {
        await driver.wait(300);
        scale.put({ vessel: 250 });
        await driver.wait(1000);
        expect(driver.isCovered()).toBeTrue();
        await end();
        const { brew } = driver.result();
        await driver.wait(10_000);

        expect(commands()).toEqual([START_P1, STOP_P1]);
        expect(machine.brews).toBeFalse();
        expect(driver.isCovered()).toBeFalse();
        expect(driver.result().brew)
          .withContext('its clock stands')
          .toEqual(brew);
      });
    }
  });

  describe('while the scale is still set back', () => {
    const setup = () => ({
      machine: machineWithTarget(),
      scale,
      settings: SLOW_SCALE,
      unanswered: true,
    });
    const openForm = async () => {
      const opening = setup();
      await openEspresso(opening);
      expect(driver.result().toScale).toEqual(['TARE', 'STOP']);
      return opening.machine;
    };
    const doneRightAfterStart = async () => {
      await driver.press('start');
      await driver.wait(100);
      await driver.press('finish');
    };

    it('are both started and stopped by a "Done" right after "Start"', async () => {
      const machine = await openForm();
      await doneRightAfterStart();
      await driver.wait(8000);

      expect(commands()).toEqual([START_P1, STOP_P1]);
      expect(machine.brews).toBeFalse();
      expect(pressures()).toEqual([]);
      const { toScale, messages } = driver.result();
      expect(toScale).toEqual(['TARE', 'STOP', 'START', 'STOP']);
      expect(messages).toEqual([]);

      await driver.press('reset');
      await driver.press('start');
      await driver.play(stopAtWeight);
      expect(received().slice(-2)).toEqual([
        [0, START_P1],
        [33060, STOP_P1],
      ]);
    });

    it('are left with a machine that stands when the form is left right after that', async () => {
      const machine = await openForm();
      await doneRightAfterStart();
      await driver.leave();
      const { toScale } = driver.result();
      await driver.wait(8000);

      expect(commands().length).toBe(2);
      expect(machine.brews).toBeFalse();
      expect(driver.result().toScale).toEqual(toScale);
      expect(driver.running()).toEqual([]);
      expect(driver.isCovered()).toBeFalse();
    });

    it('weigh and stop a barista shot that begins by then', async () => {
      const opening = setup();
      await openBaristaMode(opening);
      opening.machine.pressProgram(1);
      await driver.play(stopAtWeight);
      expect(received()).toEqual([[33060, STOP_P1]]);
      expect(driver.result().toScale)
        .withContext('without the last command of the opening')
        .toEqual(['TARE', 'STOP', 'START', 'STOP']);

      await driver.wait(6000);
      expect(shots().length).toBe(1);
      expect(driver.result().toScale.slice(4)).toEqual(SET_BACK);
    });
  });

  describe('when the brew is left', () => {
    it('start nothing any more while the scale is tared for the start', async () => {
      scale = new RecordedScale('scale', { tareTakes: 2000 });
      await openEspresso({ machine: machineWithTarget(), scale });
      scale.put({ vessel: 250 });
      await driver.wait(300);
      await driver.tap('start');
      await driver.wait(300);
      await driver.leave();
      await driver.wait(10_000);

      expect(commands()).toEqual([]);
      expect(driver.running()).toEqual([]);
      expect(driver.isCovered()).toBeFalse();
    });

    for (const [place, open] of [
      ['form', openEspresso],
      ['page of the barista mode', openBaristaMode],
    ] as const) {
      it(`are left alone while both still connect (${place})`, async () => {
        const machine = machineWithTarget();
        machine.answersAfter = 5000;
        await open({
          machine,
          scale: undefined,
          unanswered: true,
          dose: undefined,
        });
        await driver.leave();
        await driver.connectScale(scale);
        scale.put({ vessel: 250 });
        await driver.wait(10_000);

        expect(scale.commands).toEqual([]);
        expect(machine.connections).toBe(0);
        expect(driver.running()).toEqual([]);
        expect(driver.isCovered()).toBeFalse();
      });
    }

    it('are left alone while the scale is set back after a barista shot', async () => {
      const machine = machineWithTarget();
      await openBaristaMode({
        machine,
        scale,
        settings: SLOW_SCALE,
        unanswered: true,
      });
      await driver.wait(3000);
      machine.pressProgram(1);
      await driver.play(fastShot);
      await driver.wait(1500);
      const told = driver.result().toScale;
      expect(told.slice(-2)).toEqual(['STOP', 'TARE']);
      await driver.leave();
      await driver.wait(10_000);

      expect(driver.result().toScale).toEqual(told);
      expect(machine.connected).toBeFalse();
      expect(driver.running()).toEqual([]);
      expect(driver.isCovered()).toBeFalse();
    });

    it('are left alone within the second after a barista shot, and so is the next one', async () => {
      const machine = machineWithTarget();
      await openBaristaMode({ machine, scale });
      machine.pressProgram(1);
      await driver.play(fastShot);
      await driver.wait(300);
      await driver.leave();
      const left = driver.result();
      machine.pressProgram(1);
      await driver.wait(5000);

      expect(driver.result()).toEqual(left);
      expect(driver.running()).toEqual([]);
      expect(driver.isCovered()).toBeFalse();
    });
  });

  describe('with a weight that is ignored', () => {
    it('stop as soon as it counts again and is enough', async () => {
      await startEspresso({
        machine: machineWithTarget(),
        scale,
        settings: MAY_IGNORE_WEIGHT,
      });
      await driver.play(stopAtWeight, { to: 30_000 });
      await driver.press('ignore');
      await driver.play(stopAtWeight, { from: 30_000, to: 34_000 });
      expect(commands()).toEqual([START_P1]);

      await driver.press('ignore');
      await driver.play(stopAtWeight, { from: 34_000 });
      expect(commands()).toEqual([START_P1, STOP_P1]);
      expect(phase()).toBe('done');
    });

    it('stop at the weight of the next brew', async () => {
      await startEspresso({
        machine: machineWithTarget(),
        scale,
        settings: MAY_IGNORE_WEIGHT,
      });
      await driver.play(stopAtWeight, { to: 10_000 });
      await driver.press('ignore');
      await driver.play(stopAtWeight, { from: 10_000, to: 20_000 });
      await driver.press('finish');
      await driver.wait(2000);
      scale.put({ brew: 0 });
      await driver.press('reset');
      await driver.press('start');
      await driver.play(stopAtWeight);

      expect(received().slice(-2)).toEqual([
        [0, START_P1],
        [33060, STOP_P1],
      ]);
      expect(phase()).toBe('done');
    });
  });

  describe('while the app is in the background', () => {
    let radioScale: BleScale;
    const reachable = () => ({
      scale: undefined,
      devices: { scale: radioScale },
    });

    beforeEach(() => {
      radioScale = new BleScale();
    });

    it('stop at the weight, and the scale is let go only after the brew', async () => {
      await startEspresso({ machine: machineWithTarget(), ...reachable() });
      await driver.play(stopAtWeight, { to: 20_000 });
      await driver.showApp(false);
      await driver.play(stopAtWeight, { from: 20_000 });

      expect(received()).toEqual([
        [0, START_P1],
        [33060, STOP_P1],
      ]);
      expect(phase()).toBe('done');
      expect(driver.result().brew.brew_beverage_quantity).toBe(35.9);
      expect(radioScale.isConnected).toBeTrue();
      await driver.wait(1000);
      expect(radioScale.isConnected).toBeFalse();
    });

    it('stop a barista shot, and the next one once the app is back', async () => {
      const machine = machineWithTarget();
      await openBaristaMode({ machine, ...reachable() });
      machine.pressProgram(1);
      await driver.play(stopAtWeight, { to: 20_000 });
      await driver.showApp(false);
      await driver.play(stopAtWeight, { from: 20_000 });
      expect(received()).toEqual([[33060, STOP_P1]]);
      await driver.wait(3000);
      expect(radioScale.isConnected).toBeFalse();

      await driver.showApp(true);
      await driver.wait(3000);
      radioScale.put({ brew: 0 });
      machine.pressProgram(1);
      await driver.play(fastShot);
      await driver.wait(3000);
      expect(commands()).toEqual([STOP_P1, STOP_P1]);
      expect(
        shots().map(({ brew_beverage_quantity }) => brew_beverage_quantity),
      ).toEqual([35.9, 35.7]);
    });
  });
});
