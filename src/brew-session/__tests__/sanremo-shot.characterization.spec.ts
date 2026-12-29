import { SCALE_TIMER_COMMAND } from '../../classes/devices/bluetoothDevice';
import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { itKnownWrong } from '../../test-utils/known-wrong';
import { inNumbers, weighed } from './brew-in-numbers';
import { BrewSessionDriver } from './brew-session-driver';
import {
  INTERRUPTED,
  SanremoStub,
  SHOT_ENDED,
  SHOT_STARTED,
  START_P1,
  startOf,
  STOP_P1,
  STOP_P1_OVER_HTTP,
  stopOf,
} from './machine-stubs';
import { RecordedScale, SET_BACK } from './recorded-devices';
import gap from './recordings/gap.json';
import lateStop from './recordings/late-stop.json';
import stopAtWeight from './recordings/stop-at-weight.json';
import { useBrewSession } from './use-brew-session';

const {
  LISTENING,
  PROFILE_P1_CONTROLLING,
  PROFILE_P2_CONTROLLING,
  PROFILE_P3_CONTROLLING,
  MANUAL_CONTROLLING,
} = SanremoYOUMode;
const TEXT = 'PREPARATION_DEVICE.TYPE_SANREMO_YOU';
const NOT_CONFIRMED = `${TEXT}.STOP_NOT_CONFIRMED`;
const AWAY_LOGGED =
  'Brew-Brewing-Graph - SANREMO_YOU - We could not connect to websocket';

/**
 * Whole brews with a Sanremo YOU on its own firmware, from the taps in the
 * form to the requests and frames of the network. Those with a weight to
 * stop at are in brew-session.characterization.spec.ts as well.
 */
describe('Brew session', () => {
  let driver: BrewSessionDriver;
  const {
    test,
    expectUnseen,
    openBaristaMode,
    openEspresso,
    startEspresso,
    awaitShot,
    phase,
    received,
    commands,
    pressures,
  } = useBrewSession((own) => (driver = own));

  describe('a brew with a Sanremo YOU', () => {
    for (const { mode, button, program } of [
      { mode: PROFILE_P1_CONTROLLING, button: 'p1', program: 1 },
      { mode: PROFILE_P2_CONTROLLING, button: 'p2', program: 2 },
      { mode: PROFILE_P3_CONTROLLING, button: 'p3', program: 3 },
      { mode: MANUAL_CONTROLLING, button: 'man', program: 4 },
    ] as const) {
      it(`starts ${mode} over HTTP and stops it at the weight with its own number`, async () => {
        await startEspresso({
          machine: new SanremoStub({ mode, stopAtWeight: 36 }),
        });
        await driver.play(stopAtWeight);
        expect(received()).toEqual([
          [0, startOf(button)],
          [33060, stopOf(program)],
        ]);
        expect(driver.result().messages).toEqual([SHOT_STARTED, SHOT_ENDED]);
      });
    }

    it('begins its times with the shot, not with the tap', async () => {
      await startEspresso({ machine: new SanremoStub(), scale: undefined });
      await driver.wait(3500);
      const { brew, flow, messages } = driver.result();
      expect(brew.brew_time).toBe(2);
      expect(flow.pressureFlow[0].brew_time).toBe('0.0');
      expect(messages).toEqual([SHOT_STARTED]);
    });

    test('is recorded with pressure, temperature and water of each report', async () => {
      await startEspresso({ machine: new SanremoStub(), scale: undefined });
      await driver.wait(10_000);
      expect(inNumbers(driver.result().flow)).toEqual({
        pressureTime: [94, 25737.4],
        pressure: [94, 38737.5],
        temperatureTime: [94, 26149.25],
        temperature: [94, 415245],
        water: [94, 44819.5],
        waterPerSecond: [94, 10090.9],
      });
    });

    test('has no stop worked out for it without a weight to stop at', async () => {
      await startEspresso({ machine: new SanremoStub() });
      await driver.play(stopAtWeight, { to: 20_000 });
      const { flow } = driver.result();
      expect(flow.weight.length).toBeGreaterThan(190);
      expect(flow.brewbyweight).toEqual([]);
    });

    it('is stopped at no weight any more once that is taken back in the middle of its shot', async () => {
      await startEspresso({ machine: new SanremoStub({ stopAtWeight: 36 }) });
      await driver.play(stopAtWeight, { to: 20_000 });
      await driver.enter('stopWeightOfSanremo', '0');
      await driver.play(stopAtWeight, { from: 20_000 });
      expect(commands()).toEqual([START_P1]);
    });

    it('is stopped at the weight it began with when another one is typed in the middle of its shot', async () => {
      await startEspresso({ machine: new SanremoStub({ stopAtWeight: 36 }) });
      await driver.play(stopAtWeight, { to: 20_000 });
      await driver.enter('stopWeightOfSanremo', '3');
      await driver.play(stopAtWeight, { from: 20_000 });
      expect(received()).toEqual([
        [0, START_P1],
        [33060, STOP_P1],
      ]);
    });

    it('is stopped once with "Done", confirmed without a word, and read no more', async () => {
      await startEspresso({ machine: new SanremoStub({ stopAtWeight: 36 }) });
      await driver.play(stopAtWeight, { to: 20_000 });
      await driver.press('finish');
      const { length } = pressures();
      await driver.wait(5000);

      expect(received()).toEqual([
        [0, START_P1],
        [20_000, STOP_P1],
      ]);
      expect(driver.result().messages).toEqual([SHOT_STARTED]);
      expect(pressures().length).toBe(length);
    });

    it('is stopped by a "Done" that comes before it shows its shot', async () => {
      const machine = new SanremoStub();
      await openEspresso({ machine });
      const leaveScreen = driver.shareMachine();
      await driver.wait(1000);
      await driver.press('start');
      await driver.wait(100);
      await driver.press('finish');
      await driver.wait(5000);

      expect(commands()).toEqual([START_P1, STOP_P1]);
      expect(phase()).toBe('done');
      expect(pressures()).toEqual([]);
      expect(driver.result().messages).toEqual([]);
      leaveScreen();
    });

    test('is stopped over HTTP when the form is left before its start is through', async () => {
      const machine = new SanremoStub();
      await openEspresso({ machine });
      machine.answersAfter = 600;
      await driver.press('start');
      await driver.press('finish');
      await driver.leave();
      await driver.wait(5000);
      expect(commands()).toEqual([START_P1, STOP_P1_OVER_HTTP]);
    });

    it('is sent no stop by "Done" once its program has ended, as that would start it', async () => {
      const machine = new SanremoStub();
      await startEspresso({ machine });
      await driver.play(stopAtWeight, { to: 32_500 });
      machine.endShot();
      // It still drips.
      await driver.play(stopAtWeight, { from: 32_500, to: 33_500 });
      await driver.press('finish');
      await driver.wait(5000);

      expect(commands()).toEqual([START_P1]);
      expect(driver.result().messages).toEqual([SHOT_STARTED]);
    });

    test('is stopped by "Done" also in another shot, which was started at it after the stop at the weight', async () => {
      const machine = new SanremoStub({ stopAtWeight: 36 });
      await startEspresso({ machine });
      await driver.play(stopAtWeight, { to: 35_500 });
      expect(commands()).toEqual([START_P1, STOP_P1]);
      machine.pressProgram(2);
      await driver.play(stopAtWeight, { from: 35_500, to: 36_500 });
      await driver.press('finish');
      await driver.wait(3000);

      expect(commands()).toEqual([START_P1, STOP_P1, stopOf(2)]);
      expect(machine.brews).toBeFalse();
    });

    it('is recorded until the coffee is dry when its program ends by itself, and sent no stop', async () => {
      const machine = new SanremoStub({ stopAtWeight: 60 });
      await startEspresso({ machine });
      await driver.play(stopAtWeight, { to: 33_000 });
      machine.endShot();
      await driver.play(stopAtWeight, { from: 33_000 });
      await driver.wait(3000);

      expect(phase()).toBe('done');
      expect(driver.result().brew.brew_beverage_quantity).toBe(35.9);
      expect(commands()).toEqual([START_P1]);
      expect(driver.result().messages).toEqual([SHOT_STARTED]);
    });

    describe('whose coffee stops flowing before the target', () => {
      beforeEach(async () => {
        await startEspresso({ machine: new SanremoStub({ stopAtWeight: 60 }) });
        await driver.play(gap);
        await driver.wait(3000);
      });

      test('is recorded until then', () => expect(phase()).toBe('done'));

      test('is stopped', () => expect(commands()).toEqual([START_P1, STOP_P1]));
    });

    it('takes a rinse for no shot, but the paddle for one', async () => {
      const machine = new SanremoStub({ mode: LISTENING });
      await awaitShot({ machine, scale: undefined });
      machine.pressProgram(5);
      await driver.wait(5000);
      expect(driver.result().messages).not.toContain(SHOT_STARTED);
      expect(pressures()).toEqual([]);

      machine.pressProgram(6);
      await driver.wait(5000);
      expect(driver.result().messages).toContain(SHOT_STARTED);
      expect(pressures().length).toBe(49);
      expect(received()).toEqual([]);
    });

    test('is sent nothing by "Done" when the app only records', async () => {
      const machine = new SanremoStub({ mode: LISTENING });
      await awaitShot({ machine });
      machine.pressProgram(2);
      await driver.play(stopAtWeight, { to: 20_000 });
      await driver.press('finish');
      await driver.wait(5000);
      expect(received()).toEqual([]);
    });

    test('is read no more after "Done" when the app only records', async () => {
      const machine = new SanremoStub({ mode: LISTENING });
      await awaitShot({ machine });
      machine.pressProgram(2);
      await driver.play(stopAtWeight, { to: 20_000 });
      await driver.press('finish');
      const { length } = pressures();
      await driver.wait(3000);
      expect(pressures().length).toBe(length);
    });

    test('leaves a finished brew alone with its next shot when the app only records', async () => {
      const machine = new SanremoStub({ mode: LISTENING });
      await awaitShot({ machine });
      machine.pressProgram(2);
      await driver.play(stopAtWeight, { to: 20_000 });
      await driver.press('finish');
      machine.endShot();
      await driver.wait(1000);
      const done = driver.result();
      machine.pressProgram(3);
      await driver.wait(5000);

      const { brew, flow, messages } = driver.result();
      expect(phase()).toBe('done');
      expect(brew).toEqual(done.brew);
      expect(flow).toEqual(done.flow);
      expect(messages).toEqual(done.messages);
    });

    it('is read on after "Resume" when the app only records, as its shot goes on', async () => {
      const machine = new SanremoStub({ mode: LISTENING });
      await awaitShot({ machine, scale: undefined });
      machine.pressProgram(2);
      await driver.wait(5000);
      await driver.press('finish');
      await driver.wait(2000);
      const { length } = pressures();
      const { brew_time } = driver.result().brew;

      await driver.press('resume');
      await driver.wait(3000);

      // Ten times a second.
      expect(pressures().length).toBeGreaterThan(length + 25);
      expect(pressures().length).toBeLessThan(length + 35);
      // It is the same shot, which began only once.
      expect(driver.result().brew.brew_time).toBe(brew_time + 3);
      expect(driver.result().messages).toEqual([
        'BREW_BAR.WAITING',
        SHOT_STARTED,
      ]);
    });

    test('is sent nothing by "Resume"', async () => {
      await startEspresso({ machine: new SanremoStub(), scale: undefined });
      await driver.wait(5000);
      await driver.press('finish');
      await driver.wait(3000);
      await driver.press('resume');
      await driver.wait(3000);
      expect(commands()).toEqual([START_P1, STOP_P1]);
    });

    test('is read on after "Resume"', async () => {
      await startEspresso({ machine: new SanremoStub(), scale: undefined });
      await driver.wait(5000);
      await driver.press('finish');
      const { length } = pressures();
      await driver.press('resume');
      await driver.wait(2000);
      expect(pressures().length).toBeGreaterThan(length);
    });

    it('begins no time anew after "Resume", also with another shot', async () => {
      const machine = new SanremoStub();
      await startEspresso({ machine });
      await driver.play(stopAtWeight, { to: 4000 });
      await driver.press('bloom');
      await driver.play(stopAtWeight, { from: 4000, to: 20_000 });
      await driver.press('finish');
      await driver.wait(3000);
      const { brew } = driver.result();
      expect(brew.brew_time).toBe(19);
      expect(brew.coffee_blooming_time).toBe(3);
      expect(brew.coffee_first_drip_time).toBeGreaterThan(3);

      await driver.press('resume');
      machine.pressProgram(2);
      await driver.play(stopAtWeight, { from: 20_000, to: 25_000 });
      const { brew: resumed, messages } = driver.result();
      expect(resumed.brew_time).toBe(24);
      expect(resumed.coffee_blooming_time).toBe(brew.coffee_blooming_time);
      expect(resumed.coffee_first_drip_time).toBe(brew.coffee_first_drip_time);
      expect(pressures().at(-1)).toBeGreaterThan(0);
      expect(messages).toEqual([SHOT_STARTED]);
    });

    it('brews on when "Resume" takes back a "Done" from before it shows its shot', async () => {
      const machine = new SanremoStub();
      await openEspresso({ machine, scale: undefined });
      const leaveScreen = driver.shareMachine();
      await driver.wait(1000);
      await driver.press('start');
      await driver.wait(100);
      await driver.press('finish');
      await driver.press('resume');
      await driver.wait(5000);
      expect(commands()).toEqual([START_P1]);
      expect(pressures().at(-1)).toBeGreaterThan(0);
      leaveScreen();
    });

    test('does not end the brew with its pressure right after "Resume"', async () => {
      const machine = new SanremoStub();
      await startEspresso({
        machine,
        scale: undefined,
        settings: { pressure_threshold_stop_shot_active: true },
      });
      await driver.wait(15_000);
      machine.endShot();
      await driver.wait(1000);
      expect(phase()).toBe('done');
      await driver.press('resume');
      await driver.wait(3000);
      expect(phase()).toBe('running');
    });

    test('brews twice over one socket, each time with its program', async () => {
      const machine = new SanremoStub({ stopAtWeight: 36 });
      const scale = new RecordedScale();
      await startEspresso({ machine, scale });
      await driver.play(stopAtWeight);
      const first = driver.result();
      await driver.wait(3000);
      scale.put({ brew: 0 });
      await driver.press('reset');
      await driver.press('start');
      await driver.play(stopAtWeight);

      const second = driver.result();
      expect(second.toMachine.slice(-2)).toEqual([
        [0, START_P1],
        [33060, STOP_P1],
      ]);
      expect(commands()).toEqual([START_P1, STOP_P1, START_P1, STOP_P1]);
      expect(inNumbers(second.flow).weight).toEqual(
        inNumbers(first.flow).weight,
      );
      expect(machine.connections).toBe(1);
    });

    it('brews on when it is started again right after a "Done" from before it showed its shot', async () => {
      const machine = new SanremoStub();
      await startEspresso({ machine, scale: undefined });
      await driver.wait(300);
      await driver.press('finish');
      await driver.wait(300);
      await driver.press('reset');
      await driver.press('start');
      await driver.wait(10_000);

      expect(commands()).toEqual([START_P1, STOP_P1, START_P1]);
      expect(phase()).toBe('running');
      expect(pressures().at(-1)).toBe(9);
      expect(driver.result().messages).toEqual([SHOT_STARTED]);
    });

    it('stops where its brew is thrown away with the button of the scale, and brews the next one', async () => {
      const machine = new SanremoStub();
      const scale = new RecordedScale();
      await startEspresso({ machine, scale });
      await driver.wait(5000);
      scale.pressButton(SCALE_TIMER_COMMAND.RESET);
      await driver.wait(5000);
      expect(commands()).toEqual([START_P1, STOP_P1]);
      expect(machine.brews).toBeFalse();
      expect(phase()).toBe('before');

      await driver.press('start');
      await driver.wait(5000);
      expect(commands()).toEqual([START_P1, STOP_P1, START_P1]);
      expect(machine.brews).toBeTrue();
      expect(phase()).toBe('running');
    });

    describe('that is started again right after "Done" and "Reset"', () => {
      let machine: SanremoStub;

      /** The next "Start" comes about half a second after the stop. */
      beforeEach(async () => {
        machine = new SanremoStub();
        await startEspresso({ machine, scale: undefined, otherMethod: {} });
        await driver.wait(5000);
        await driver.press('finish');
        await driver.press('reset');
        await driver.press('start');
      });

      it('brews on, as the start waits until the shot before has stopped for good', async () => {
        await driver.wait(10_000);
        expect(commands()).toEqual([START_P1, STOP_P1, START_P1]);
        const [stop, start] = machine.received.slice(-2);
        expect(start.at - stop.at).toBe(2000);
        expect(machine.brews).toBeTrue();

        const { brew, messages } = driver.result();
        expect(phase()).toBe('running');
        expect(messages).toEqual([SHOT_STARTED, SHOT_STARTED]);
        // It counts from its own shot on.
        expect(brew.brew_time).toBe(8);
        expect(pressures().at(-1)).toBe(9);
      });

      for (const [name, end] of [
        ['"Done" comes', () => driver.press('finish')],
        ['the form is left', () => driver.leave()],
        ['another method is chosen', () => driver.changeMethod()],
      ] as const) {
        it(`is not started any more when ${name} before its start has gone out`, async () => {
          await driver.wait(500);
          await end();
          await driver.wait(10_000);
          expect(commands()).toEqual([START_P1, STOP_P1]);
          expect(machine.brews).toBeFalse();
        });
      }
    });

    it('is let go when another method is chosen in the middle of its shot, which is weighed on', async () => {
      const machine = new SanremoStub({ stopAtWeight: 36 });
      await startEspresso({ machine, otherMethod: {} });
      await driver.play(stopAtWeight, { to: 20_000 });
      const { length } = driver.result().flow.weight;
      await driver.changeMethod();
      await driver.play(stopAtWeight, { from: 21_000 });

      expect(driver.result().flow.weight.length).toBe(
        length +
          10 +
          stopAtWeight.readings.filter(([ms]) => ms >= 21_000).length,
      );
      expect(commands()).toEqual([START_P1]);
    });

    it('is read no more once another method is chosen, also while another screen uses it', async () => {
      await openEspresso({
        machine: new SanremoStub(),
        scale: undefined,
        otherMethod: {},
      });
      const leaveScreen = driver.shareMachine();
      await driver.press('start');
      await driver.wait(5000);
      await driver.changeMethod();
      const { length } = pressures();
      await driver.wait(3000);
      expect(pressures().length).toBe(length);
      expect(phase()).toBe('running');
      leaveScreen();
    });

    it('says when a start does not get through', async () => {
      expectUnseen([
        'SanremoYOUDevice: /api/action/p1/start failed: UNREACHABLE: Failed to fetch',
      ]);
      const machine = new SanremoStub();
      await openEspresso({ machine });
      machine.unreachable = true;
      await driver.press('start');
      await driver.wait(3000);
      expect(driver.result().messages).toEqual([
        'PREPARATION_DEVICE.SHOT_START_FAILED',
      ]);
      expect(commands()).toEqual([]);
      expect(phase()).toBe('running');
    });

    it('is no machine of the brew when it is away on opening, and the brew says so', async () => {
      expectUnseen([
        'SanremoYOUDevice: Error in deviceConnected(): TypeError: Failed to fetch',
      ]);
      const machine = new SanremoStub();
      machine.unreachable = true;
      await openEspresso({ machine, scale: undefined });
      machine.unreachable = false;
      await driver.press('start');
      await driver.wait(3000);

      expect(driver.result().messages).toEqual([
        `${TEXT}.ERROR_CONNECTION_COULD_NOT_BE_ESTABLISHED`,
      ]);
      expect(driver.result().brew.brew_time).toBe(3);
      expect(received()).toEqual([]);
      expect(machine.connections).toBe(0);
    });

    describe('whose socket breaks', () => {
      it('is connected again by itself and stopped at the weight all the same', async () => {
        const machine = new SanremoStub({ stopAtWeight: 36 });
        await startEspresso({ machine });
        await driver.play(stopAtWeight, { to: 10_000 });
        machine.dropSocket();
        await driver.play(stopAtWeight, { from: 10_000, to: 12_000 });
        machine.takeSockets();
        await driver.play(stopAtWeight, { from: 12_000 });

        expect(received()).toEqual([
          [0, START_P1],
          [33060, STOP_P1],
        ]);
        expect(driver.result().messages).toEqual([
          SHOT_STARTED,
          INTERRUPTED,
          SHOT_ENDED,
        ]);
        expect(phase()).toBe('done');
      });

      test('adds nothing to the graph meanwhile', async () => {
        const machine = new SanremoStub();
        await startEspresso({ machine, scale: undefined });
        await driver.wait(5000);
        machine.dropSocket();
        await driver.wait(1000);
        const { length } = pressures();
        await driver.wait(2000);
        expect(pressures().length).toBe(length);
        machine.takeSockets();
        await driver.wait(3000);
        expect(pressures().length).toBeGreaterThan(length);
      });

      it('is said to be away, once in a brew', async () => {
        const machine = new SanremoStub();
        await startEspresso({ machine, scale: undefined });
        await driver.wait(5000);
        for (let time = 0; time < 2; time++) {
          machine.dropSocket();
          await driver.wait(1000);
          machine.takeSockets();
          await driver.wait(3000);
        }
        expect(driver.result().messages).toEqual([SHOT_STARTED, INTERRUPTED]);
      });

      it('is said to be away in passing when "Resume" does not find it, as the app goes on looking', async () => {
        const machine = new SanremoStub();
        await startEspresso({ machine, scale: undefined });
        await driver.wait(5000);
        await driver.press('finish');
        await driver.wait(3000);
        machine.dropSocket();
        await driver.press('resume');
        await driver.wait(3000);
        expect(phase()).toBe('running');
        expect(driver.result().messages).toEqual([SHOT_STARTED, INTERRUPTED]);
      });

      it('is said so once also when the brew goes on after "Resume"', async () => {
        const machine = new SanremoStub({ mode: LISTENING });
        await awaitShot({ machine, scale: undefined });
        machine.pressProgram(1);
        await driver.wait(5000);
        const told = ['BREW_BAR.WAITING', SHOT_STARTED, INTERRUPTED];
        machine.dropSocket();
        await driver.wait(1000);
        expect(driver.result().messages).toEqual(told);

        await driver.press('finish');
        await driver.press('resume');
        machine.takeSockets();
        await driver.wait(4000);
        machine.dropSocket();
        await driver.wait(1000);
        expect(driver.result().messages).toEqual(told);
      });

      it('is said so again in the next brew', async () => {
        const machine = new SanremoStub();
        await startEspresso({ machine, scale: undefined });
        const breaks = async () => {
          await driver.wait(5000);
          machine.dropSocket();
          await driver.wait(1000);
          machine.takeSockets();
          await driver.wait(3000);
        };
        await breaks();
        await driver.press('finish');
        await driver.wait(3000);
        await driver.press('reset');
        await driver.press('start');
        await breaks();
        expect(driver.result().messages).toEqual([
          SHOT_STARTED,
          INTERRUPTED,
          SHOT_STARTED,
          INTERRUPTED,
        ]);
      });

      it('is said to be away while the brew waits for its shot, but not after the brew', async () => {
        const machine = new SanremoStub({ mode: LISTENING });
        await awaitShot({ machine });
        await driver.wait(1000);
        machine.dropSocket();
        await driver.wait(1000);
        machine.takeSockets();
        await driver.wait(3000);
        expect(phase()).toBe('waiting');
        const told = ['BREW_BAR.WAITING', INTERRUPTED];
        expect(driver.result().messages).toEqual(told);

        await driver.press('stopWaiting');
        machine.dropSocket();
        await driver.wait(1000);
        expect(driver.result().messages).toEqual(told);
      });

      it('is stopped over HTTP while it has no socket, as the app started it', async () => {
        const machine = new SanremoStub({ stopAtWeight: 36 });
        await startEspresso({ machine });
        await driver.play(stopAtWeight, { to: 32_000 });
        machine.dropSocket();
        await driver.play(stopAtWeight, { from: 32_000 });
        machine.takeSockets();
        await driver.wait(5000);

        expect(received()).toEqual([
          [0, START_P1],
          [33060, STOP_P1_OVER_HTTP],
        ]);
        // Nothing confirms it, so nobody can say that the shot has ended.
        expect(driver.result().messages).toEqual([
          SHOT_STARTED,
          INTERRUPTED,
          `${TEXT}.STOP_SENT`,
        ]);
      });

      test('is read in the next brew as soon as it is back, also when that began without it', async () => {
        expectUnseen([AWAY_LOGGED]);
        const machine = new SanremoStub();
        await startEspresso({ machine, scale: undefined });
        await driver.wait(5000);
        machine.dropSocket();
        await driver.press('finish');
        await driver.wait(2000);
        await driver.press('reset');
        await driver.press('start');
        await driver.wait(2000);
        expect(commands()).toEqual([START_P1, STOP_P1_OVER_HTTP, START_P1]);

        machine.takeSockets();
        await driver.wait(4000);
        expect(pressures().length).toBeGreaterThan(0);
        machine.endShot();
        await driver.wait(500);
        expect(phase()).toBe('done');
      });

      it('is stopped with "Done" after a stop at the weight that did not get through', async () => {
        expectUnseen([
          'SanremoYOUDevice: /api/action/p1/stop failed: UNREACHABLE: Failed to fetch',
        ]);
        const machine = new SanremoStub({ stopAtWeight: 36 });
        await startEspresso({ machine });
        await driver.play(stopAtWeight, { to: 32_000 });
        machine.dropSocket();
        machine.unreachable = true;
        await driver.play(stopAtWeight, { from: 32_000, to: 34_000 });
        const told = [SHOT_STARTED, INTERRUPTED, NOT_CONFIRMED];
        expect(driver.result().messages).toEqual(told);
        expect(commands()).toEqual([START_P1]);

        machine.unreachable = false;
        machine.takeSockets();
        await driver.play(stopAtWeight, { from: 34_000, to: 36_500 });
        expect(commands())
          .withContext('with no weight after it')
          .toEqual([START_P1]);
        await driver.press('finish');
        await driver.wait(3000);
        expect(commands()).toEqual([START_P1, STOP_P1]);
        expect(driver.result().messages).toEqual(told);
      });

      test('is sent nothing more by "Done" after a stop at the weight that got through', async () => {
        const machine = new SanremoStub({ stopAtWeight: 36 });
        await startEspresso({ machine });
        await driver.play(stopAtWeight, { to: 32_000 });
        machine.dropSocket();
        await driver.play(stopAtWeight, { from: 32_000, to: 36_500 });
        await driver.press('finish');
        await driver.wait(8000);
        expect(commands()).toEqual([START_P1, STOP_P1_OVER_HTTP]);
        expect(driver.result().messages).not.toContain(NOT_CONFIRMED);
      });

      it('leaves a stop unconfirmed when it breaks right after it', async () => {
        expectUnseen([
          'SanremoYOUDevice: Connection lost before the stop was confirmed',
        ]);
        const machine = new SanremoStub({ stopAtWeight: 36 });
        await startEspresso({ machine });
        await driver.play(stopAtWeight, { to: 33_200 });
        machine.dropSocket();
        await driver.wait(1000);
        machine.takeSockets();
        await driver.wait(5000);

        expect(commands()).toEqual([START_P1, STOP_P1]);
        expect(driver.result().messages).toEqual([
          SHOT_STARTED,
          NOT_CONFIRMED,
          INTERRUPTED,
        ]);
      });

      it('is given up with a question after twelve seconds, and tried once more with a yes', async () => {
        const question = `${TEXT}.CONNECTION_LOST_PLEASE_RECONNECT`;
        const machine = new SanremoStub();
        await startEspresso({ machine, scale: undefined });
        await driver.wait(5000);
        machine.dropSocket();
        await driver.wait(12_000);
        expect(machine.connections).toBe(11);
        expect(driver.result().messages).not.toContain(question);
        await driver.wait(500);
        expect(driver.result().messages).toContain(question);

        machine.takeSockets();
        await driver.wait(500);
        expect(machine.connected).toBeTrue();
      });

      it('says at the start that there is no connection, and still starts it', async () => {
        expectUnseen([AWAY_LOGGED]);
        const machine = new SanremoStub();
        await openEspresso({ machine });
        machine.dropSocket();
        await driver.press('start');
        await driver.wait(1000);
        expect(driver.result().messages).toEqual([
          `${TEXT}.WE_COULD_NOT_CONNECT`,
        ]);
        expect(commands()).toEqual([START_P1]);
      });

      it('leaves the time to a brew that began while the driver looked for it, which then never says whether it is there', async () => {
        const machine = new SanremoStub();
        await openEspresso({ machine, scale: undefined });
        const leaveScreen = driver.shareMachine();
        await driver.wait(1000);
        machine.dropSocket();
        const { connections } = machine;
        await jasmine.spyOnGlobalErrorsAsync(async (uncaught) => {
          while (machine.connections === connections) {
            await driver.wait(10);
          }
          await driver.press('start');
          await driver.wait(6000);
          expect(uncaught)
            .withContext('as the attempt it waits for has failed')
            .toHaveBeenCalledTimes(1);
        });
        await driver.press('bloom');
        machine.takeSockets();
        await driver.wait(4000);

        expect(pressures().length).toBeGreaterThan(0);
        const { brew, messages } = driver.result();
        expect(brew.brew_time).toBe(10);
        expect(brew.coffee_blooming_time).toBe(6);
        expect(messages).toEqual([INTERRUPTED]);
        leaveScreen();
      });

      it('leaves it also to one whose shot does not show yet by then', async () => {
        const machine = new SanremoStub();
        await startEspresso({ machine, scale: undefined });
        await driver.wait(200);
        machine.dropSocket();
        await driver.wait(3000);
        machine.takeSockets();
        await driver.wait(3800);

        expect(pressures().length).toBeGreaterThan(0);
        expect(driver.result().brew.brew_time).toBe(7);
        expect(driver.result().messages).toEqual([INTERRUPTED]);
      });

      it('begins the brew that waits for it with its shot all the same', async () => {
        const machine = new SanremoStub({ mode: LISTENING });
        await awaitShot({ machine, scale: undefined });
        await driver.wait(1000);
        machine.dropSocket();
        await driver.wait(1000);
        machine.takeSockets();
        await driver.wait(3000);
        machine.pressProgram(2);
        await driver.wait(4000);

        expect(phase()).toBe('running');
        expect(driver.result().brew.brew_time).toBe(3);
        expect(driver.result().messages).toEqual([
          'BREW_BAR.WAITING',
          INTERRUPTED,
          SHOT_STARTED,
        ]);
      });

      describe('before the start, and is there again during the shot', () => {
        let machine: SanremoStub;

        beforeEach(async () => {
          expectUnseen([AWAY_LOGGED]);
          machine = new SanremoStub();
          await openEspresso({ machine, scale: undefined });
          machine.dropSocket();
          await driver.press('start');
          await driver.wait(1000);
          machine.takeSockets();
          await driver.wait(5000);
        });

        test('is connected by then', () =>
          expect(machine.connected).toBeTrue());

        test('is read from then on', () =>
          expect(pressures().length).toBeGreaterThan(0));

        it('leaves the time to the brew, which began with the tap', () => {
          expect(driver.result().brew.brew_time).toBe(6);
          expect(driver.result().messages).toEqual([
            `${TEXT}.WE_COULD_NOT_CONNECT`,
          ]);
        });
      });
    });

    describe('that falls silent right after its stop at the weight', () => {
      /** The app has given the stop up and said so. */
      const givenUp = async (machine: SanremoStub) => {
        expectUnseen([jasmine.stringContaining('Stop not confirmed')]);
        await startEspresso({ machine });
        await driver.play(stopAtWeight, { to: 33_100 });
        machine.silent = true;
        await driver.play(stopAtWeight, { from: 33_100, to: 36_300 });
        expect(phase()).toBe('running');
        expect(driver.result().messages).toEqual([SHOT_STARTED, NOT_CONFIRMED]);
      };

      it('is not started again by "Done" when it has taken the stop', async () => {
        const machine = new SanremoStub({ stopAtWeight: 36 });
        await givenUp(machine);
        await driver.press('finish');
        await driver.wait(1000);
        machine.silent = false;
        await driver.wait(5000);

        expect(commands()).toEqual([START_P1, STOP_P1]);
        expect(machine.brews).toBeFalse();
        expect(phase()).toBe('done');
      });

      it('is stopped by "Done" when it has not, as soon as its reports show that', async () => {
        const machine = new SanremoStub({ stopAtWeight: 36 });
        machine.ignoresStops = true;
        await givenUp(machine);
        await driver.press('finish');
        await driver.wait(1000);
        machine.ignoresStops = false;
        machine.silent = false;
        await driver.wait(5000);

        expect(commands()).toEqual([START_P1, STOP_P1, STOP_P1]);
        expect(machine.brews).toBeFalse();
      });
    });

    describe('that another screen uses as well', () => {
      it('has one socket for both, which stays with the screen', async () => {
        const machine = new SanremoStub({ stopAtWeight: 36 });
        await openEspresso({ machine });
        expect(machine.connections).toBe(0);
        const leaveScreen = driver.shareMachine();
        await driver.wait(1000);
        expect(machine.connected).toBeTrue();

        await driver.press('start');
        await driver.play(stopAtWeight);
        await driver.wait(3000);
        expect(received()).toEqual([
          [0, START_P1],
          [33060, STOP_P1],
        ]);

        await driver.leave();
        await driver.wait(10_000);
        expect(machine.connected).withContext('for the screen').toBeTrue();
        expect(machine.connections).toBe(1);

        leaveScreen();
        expect(machine.connected).toBeFalse();
        await driver.wait(2000);
        expect(driver.running()).toEqual([]);
      });

      it('leaves its socket to the brew when the screen goes first', async () => {
        const machine = new SanremoStub();
        await openEspresso({ machine, scale: undefined });
        const leaveScreen = driver.shareMachine();
        await driver.press('start');
        await driver.wait(3000);
        leaveScreen();
        await driver.wait(3000);
        expect(machine.connected).toBeTrue();
        expect(pressures().length).toBe(54);
        expect(machine.connections).toBe(1);
      });

      it('is read no more by a brew that was left while the socket opened', async () => {
        const machine = new SanremoStub();
        await openEspresso({ machine });
        const leaveScreen = driver.shareMachine();
        await driver.press('start');
        await driver.leave();
        await driver.wait(1000);
        leaveScreen();
        await driver.wait(2000);
        expect(driver.running()).toEqual([]);
      });
    });

    describe('that has not answered yet when the form is left', () => {
      test('is connected to no more', async () => {
        const machine = new SanremoStub();
        machine.answersAfter = 5000;
        await openEspresso({ machine, unanswered: true, dose: undefined });
        await driver.leave();
        await driver.wait(10_000);
        expect(machine.connections).toBe(0);
        expect(received()).toEqual([]);
      });

      test('lets the brew use no other device afterwards', async () => {
        const machine = new SanremoStub();
        machine.answersAfter = 5000;
        await openEspresso({ machine, unanswered: true, dose: undefined });
        await driver.leave();
        const left = driver.result().toScale;
        await driver.wait(10_000);
        expect(driver.result().toScale).toEqual(left);
      });

      test('is read no more when its socket opens late', async () => {
        const machine = new SanremoStub();
        await openEspresso({ machine });
        await driver.press('start');
        await driver.leave();
        await driver.wait(5000);
        expect(machine.connected).toBeFalse();
        expect(driver.running()).toEqual([]);
        expect(pressures()).toEqual([]);
      });
    });
  });

  describe('a shot in the barista mode', () => {
    const stored = {
      stopAtWeightP1: 30,
      stopAtWeightP2: 32,
      stopAtWeightP3: 34,
      stopAtWeightM: 36,
    };

    for (const [program, ms] of [
      [1, 29788],
      [2, 30778],
      [3, 32068],
      [4, 33060],
    ] as const) {
      test(`stops program ${program} at its own weight with its own number`, async () => {
        const machine = new SanremoStub({ stored });
        await openBaristaMode({ machine });
        machine.pressProgram(program);
        await driver.play(stopAtWeight);
        expect(received()).toEqual([[ms, stopOf(program)]]);
      });
    }

    it('begins neither with a rinse nor with the paddle', async () => {
      const machine = new SanremoStub({ stored });
      await openBaristaMode({ machine });
      machine.pressProgram(5);
      await driver.wait(3000);
      machine.pressProgram(6);
      await driver.wait(3000);
      expect(driver.result().messages).toEqual([]);
      expect(driver.result().toScale).toEqual(SET_BACK);
      expect(pressures()).toEqual([]);
    });

    it('is recorded and stopped also when the socket opened only after the page', async () => {
      expectUnseen([AWAY_LOGGED]);
      const machine = new SanremoStub({ stored });
      machine.dropSocket();
      await openBaristaMode({ machine });
      machine.takeSockets();
      await driver.wait(5000);
      machine.pressProgram(4);
      await driver.play(stopAtWeight);
      await driver.wait(3000);
      expect(received()).toEqual([[33060, stopOf(4)]]);
      expect(driver.result().shots.length).toBe(1);
    });

    it('waits with its stop for the socket, as it was started at the machine', async () => {
      const machine = new SanremoStub({ stored });
      await openBaristaMode({ machine });
      machine.pressProgram(4);
      await driver.play(stopAtWeight, { to: 32_000 });
      machine.dropSocket();
      await driver.play(stopAtWeight, { from: 32_000, to: 35_000 });
      expect(received()).toEqual([]);
      machine.takeSockets();
      await driver.play(stopAtWeight, { from: 35_000 });
      await driver.wait(3000);
      expect(received()).toEqual([[35620, stopOf(4)]]);
      expect(driver.result().messages).toEqual([
        SHOT_STARTED,
        INTERRUPTED,
        SHOT_ENDED,
      ]);
    });

    it('is not stopped when the socket stays away for five seconds, and says so', async () => {
      expectUnseen([
        'SanremoYOUDevice: Stop not sent, no status from the machine within 5000 ms',
      ]);
      const machine = new SanremoStub({ stored: { stopAtWeightM: 40 } });
      await openBaristaMode({ machine });
      machine.pressProgram(4);
      await driver.play(lateStop, { to: 47_000 });
      machine.dropSocket();
      await driver.play(lateStop, { from: 47_000 });
      // It brews on.
      await driver.play(weighed(3, (second) => 44 + second));
      expect(received()).toEqual([]);
      expect(driver.result().messages).toEqual([
        SHOT_STARTED,
        INTERRUPTED,
        NOT_CONFIRMED,
      ]);
    });

    it('is not started again with the button of the scale when nobody knows whether its stop got through', async () => {
      expectUnseen([
        jasmine.stringContaining('Stop not confirmed'),
        jasmine.stringContaining('No data from machine'),
      ]);
      const machine = new SanremoStub({ stored: { stopAtWeightP1: 36 } });
      const scale = new RecordedScale();
      await openBaristaMode({ machine, scale });
      machine.pressProgram(1);
      await driver.play(stopAtWeight, { to: 33_100 });
      machine.silent = true;
      await driver.play(stopAtWeight, { from: 33_100, to: 36_300 });
      scale.pressButton(SCALE_TIMER_COMMAND.STOP);
      await driver.wait(1000);
      machine.silent = false;
      await driver.wait(5000);

      expect(commands()).toEqual([STOP_P1]);
      expect(machine.brews).toBeFalse();
      expect(driver.result().shots.length).toBe(1);
      expect(driver.result().messages).toEqual([SHOT_STARTED, NOT_CONFIRMED]);
    });

    describe('that nobody waits for any more', () => {
      test('leaves the machine alone when its answer comes after the page was left', async () => {
        const machine = new SanremoStub({ stored });
        machine.answersAfter = 5000;
        await openBaristaMode({ machine, unanswered: true });
        await driver.leave();
        await driver.wait(10_000);
        expect(machine.connections).toBe(0);
        expect(received()).toEqual([]);
      });

      it('says nothing of a machine that does not answer after the page was left', async () => {
        expectUnseen([
          'SanremoYOUDevice: Error in deviceConnected(): TypeError: Failed to fetch',
        ]);
        const machine = new SanremoStub({ stored });
        machine.answersAfter = 5000;
        machine.unreachable = true;
        await openBaristaMode({ machine, unanswered: true });
        await driver.leave();
        await driver.wait(10_000);
        expect(driver.result().messages).toEqual([]);
      });

      it('is not read on the connection that the page of the machine keeps', async () => {
        const machine = new SanremoStub({ stored });
        await openBaristaMode({ machine });
        const leaveScreen = driver.shareMachine();
        machine.pressProgram(1);
        await driver.play(stopAtWeight, { to: 10_000 });
        await driver.leave();
        const left = driver.result();
        await driver.wait(5000);
        expect(machine.connected).toBeTrue();
        expect(driver.result().flow).toEqual(left.flow);
        leaveScreen();
        await driver.wait(2000);
        expect(driver.running()).toEqual([]);
      });
    });
  });
});
