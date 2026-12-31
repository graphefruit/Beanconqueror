import { Move2Device } from '../../classes/preparationDevice/move2/move2Device';
import { itKnownWrong } from '../../test-utils/known-wrong';
import { inNumbers } from './brew-in-numbers';
import { BrewSessionDriver } from './brew-session-driver';
import { INTERRUPTED } from './machine-stubs';
import { MOVE2, MOVE2_STARTED, Move2Stub } from './move2-stub';
import { RecordedScale } from './recorded-devices';
import gap from './recordings/gap.json';
import stopAtWeight from './recordings/stop-at-weight.json';
import { useBrewSession } from './use-brew-session';

const {
  WAKE_UP,
  START,
  STOP,
  PREINFUSION,
  REMOTE_PREINFUSION,
  OVERWRITE_SHOT_TIME,
  LEAVE_SHOT_TIME,
} = MOVE2;

/**
 * Whole brews with a Move 2, from the taps in the form to the registers of
 * the machine. The bytes themselves are in move2Device.spec.ts.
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

  describe('a brew with a Move 2', () => {
    test('takes over the shot time while the form is open, and nothing else before the start', async () => {
      await openEspresso({ machine: new Move2Stub() });
      await driver.wait(2000);
      expect(commands()).toEqual([OVERWRITE_SHOT_TIME]);

      await driver.leave();
      await driver.wait(2000);
      expect(commands()).toEqual([OVERWRITE_SHOT_TIME, LEAVE_SHOT_TIME]);
    });

    it('is woken up and started with a tap, without a pause of its own', async () => {
      await startEspresso({ machine: new Move2Stub() });
      expect(commands()).toEqual([OVERWRITE_SHOT_TIME, ...MOVE2_STARTED]);
      expect(driver.result().messages).toEqual([]);
    });

    test('gets the pause of the preinfusion before the start, in tenths of a second', async () => {
      await startEspresso({
        machine: new Move2Stub({ preinfusion: { start: 3.5, time: 30 } }),
      });
      expect(commands().slice(1)).toEqual([
        WAKE_UP,
        PREINFUSION,
        REMOTE_PREINFUSION,
        '2012=35',
        '2013=300',
        START,
      ]);
    });

    it('says that a start did not get through', async () => {
      const machine = new Move2Stub();
      await openEspresso({ machine });
      machine.refuseCommands();
      await driver.press('start');

      expect(driver.result().messages).toEqual([
        'PREPARATION_DEVICE.SHOT_START_FAILED',
      ]);
      expect(phase()).toBe('running');
    });

    it('is told to start also while it is connected again, and says that this did not get through', async () => {
      const machine = new Move2Stub();
      await openEspresso({ machine });
      machine.goAway();
      await driver.wait(1000);
      const starts = spyOn(
        Move2Device.prototype,
        'startShot',
      ).and.callThrough();

      await driver.connectMachineAgain();
      await driver.press('start');

      expect(starts).toHaveBeenCalledTimes(1);
      expect(commands()).toEqual([OVERWRITE_SHOT_TIME]);
      expect(driver.result().messages).toEqual([
        'PREPARATION_DEVICE.SHOT_START_FAILED',
      ]);
      expect(phase()).toBe('running');
    });

    test('is recorded with its pressure and with the temperature the boiler had at the start', async () => {
      await startEspresso({ machine: new Move2Stub(), scale: undefined });
      await driver.wait(5000);

      // It reports five times a second and is read ten times.
      expect(pressures().slice(0, 16)).toEqual([
        0.3, 0.3, 0.9, 0.9, 1.5, 1.5, 2.1, 2.1, 2.7, 2.7, 3.3, 3.3, 3.9, 3.9,
        4.5, 4.5,
      ]);
      expect(Math.max(...pressures())).toBe(9);
      expect(pressures().length).toBe(50);
      expect(new Set(temperatures())).toEqual(new Set([93]));
      expect(temperatures().length).toBe(50);
    });

    it('is stopped once ahead of the target, and recorded until the coffee is dry', async () => {
      await startEspresso({ machine: new Move2Stub({ stopAtWeight: 36 }) });
      await driver.play(stopAtWeight);

      const { brew, flow, toMachine, messages } = driver.result();
      expect(toMachine.at(-1)).toEqual([33060, STOP]);
      expect(commands()).toEqual([OVERWRITE_SHOT_TIME, ...MOVE2_STARTED, STOP]);
      expect(messages).toEqual(['PREPARATION_DEVICE.TYPE_MOVE2.SHOT_ENDED']);
      expect(phase()).toBe('done');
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
        pressureTime: [376, 1743813.06],
        pressure: [376, 490114.5],
        temperatureTime: [376, 1743813.06],
        temperature: [376, 6591468],
        predictedFlow: [378, 84217.99],
      });
    });

    test('ends the recording with its stop when the setting is off', async () => {
      await startEspresso({
        machine: new Move2Stub({ stopAtWeight: 36 }),
        settings: {},
      });
      await driver.play(stopAtWeight);

      expect(received().at(-1)).toEqual([33060, STOP]);
      expect(commands().filter((command) => command === STOP).length).toBe(1);
      expect(phase()).toBe('done');
      expect(driver.result().brew.brew_time).toBe(33);
    });

    test('is stopped at no weight without a target', async () => {
      await startEspresso({ machine: new Move2Stub() });
      await driver.play(stopAtWeight, { to: 36_000 });
      expect(commands()).toEqual([OVERWRITE_SHOT_TIME, ...MOVE2_STARTED]);
      expect(phase()).withContext('while it still drips').toBe('running');
    });

    it('is stopped at the weight it began with when another one is typed in the middle of its shot, also once the scale has come back', async () => {
      const scale = new RecordedScale();
      await startEspresso({
        machine: new Move2Stub({ stopAtWeight: 36 }),
        scale,
      });
      await driver.play(stopAtWeight, { to: 20_000 });
      await driver.enter('stopWeightOfMove2', '3');
      await driver.disconnectScale();
      await driver.wait(1000);
      await driver.connectScale(scale.connectedAgain());
      await driver.play(stopAtWeight, { from: 21_000 });
      expect(received().filter(([, command]) => command === STOP)).toEqual([
        [33060, STOP],
      ]);
    });

    it('is stopped at no weight any more once that is taken back in the middle of its shot', async () => {
      await startEspresso({ machine: new Move2Stub({ stopAtWeight: 36 }) });
      await driver.play(stopAtWeight, { to: 20_000 });
      await driver.enter('stopWeightOfMove2', '0');
      await driver.play(stopAtWeight, { from: 20_000 });
      expect(commands()).toEqual([OVERWRITE_SHOT_TIME, ...MOVE2_STARTED]);
    });

    it('has no weight in its shot once that is taken back in the middle of it, also where a view has read it before', async () => {
      const machine = new Move2Stub({ stopAtWeight: 36 });
      await startEspresso({ machine });
      expect(driver.stopsAt()).toEqual({ grams: 36, by: 'machine' });

      await driver.enter('stopWeightOfMove2', '0');
      await driver.press('finish');

      expect(driver.stopsAt()).toBeNull();
      const [stopped] = driver.events().slice(-1);
      expect(stopped).toEqual({
        kind: 'stopped',
        shot: jasmine.objectContaining({ target: undefined }),
      });
    });

    describe('whose shot is over', () => {
      beforeEach(async () => {
        const machine = new Move2Stub({ stopAtWeight: 36 });
        await openEspresso({ machine, otherMethod: {} });
        expect(driver.stopsAt()).toEqual({ grams: 36, by: 'machine' });
        await driver.press('start');
        await driver.play(stopAtWeight, { to: 20_000 });
        await driver.press('finish');
      });

      for (const [what, prepares, next] of [
        [
          'the weight is cleared',
          () => driver.enter('stopWeightOfMove2', '0'),
          null,
        ],
        [
          'another weight is typed',
          () => driver.enter('stopWeightOfMove2', '40'),
          { grams: 40, by: 'machine' } as const,
        ],
        ['another method is chosen', () => driver.changeMethod(), null],
      ] as const) {
        it(`shows where that was to stop until the reset, also where ${what} for the next one`, async () => {
          await prepares();
          expect(driver.stopsAt()).toEqual({ grams: 36, by: 'machine' });

          await driver.press('reset');
          expect(driver.stopsAt()).toEqual(next);
        });
      }
    });

    it('is stopped once with "Done", and read no more', async () => {
      await startEspresso({ machine: new Move2Stub({ stopAtWeight: 36 }) });
      await driver.play(stopAtWeight, { to: 20_000 });
      await driver.press('finish');
      const { length } = pressures();
      await driver.wait(3000);

      expect(commands()).toEqual([OVERWRITE_SHOT_TIME, ...MOVE2_STARTED, STOP]);
      expect(driver.result().messages).toEqual([]);
      expect(pressures().length).toBe(length);
    });

    test('is stopped no second time with "Done" while the coffee still drips', async () => {
      await startEspresso({ machine: new Move2Stub({ stopAtWeight: 36 }) });
      await driver.play(stopAtWeight, { to: 34_500 });
      await driver.press('finish');
      const { length } = pressures();
      await driver.wait(2000);

      expect(received().filter(([, command]) => command === STOP)).toEqual([
        [33060, STOP],
      ]);
      expect(pressures().length).toBe(length);
    });

    describe('whose coffee stops flowing before the target', () => {
      beforeEach(async () => {
        await startEspresso({ machine: new Move2Stub({ stopAtWeight: 60 }) });
        await driver.play(gap);
        await driver.wait(2000);
      });

      test('is recorded until then, and read no more', async () => {
        expect(phase()).toBe('done');
        const { length } = pressures();
        await driver.wait(2000);
        expect(pressures().length).toBe(length);
      });

      test('is stopped', () =>
        expect(commands().slice(1)).toEqual([...MOVE2_STARTED, STOP]));
    });

    test('ends the brew with the fall of its pressure where the settings say so and no scale is there', async () => {
      const machine = new Move2Stub();
      await startEspresso({
        machine,
        scale: undefined,
        settings: { pressure_threshold_stop_shot_active: true },
      });
      await driver.wait(15_000);
      expect(phase()).toBe('running');
      machine.endShot();
      await driver.wait(3000);

      expect(phase()).toBe('done');
      expect(driver.result().brew.brew_time).toBe(15);
      expect(pressures().at(-1)).toBe(0);
      expect(commands()).toEqual([OVERWRITE_SHOT_TIME, ...MOVE2_STARTED]);
    });

    it('is read no more once another method is chosen in the middle of its shot', async () => {
      await startEspresso({ machine: new Move2Stub(), otherMethod: {} });
      await driver.wait(5000);
      await driver.changeMethod();
      const { length } = pressures();
      await driver.wait(2000);
      expect(pressures().length).toBe(length);
      expect(commands().at(-1)).toBe(LEAVE_SHOT_TIME);
    });

    test('is sent nothing by "Resume"', async () => {
      await startEspresso({ machine: new Move2Stub() });
      await driver.wait(5000);
      await driver.press('finish');
      await driver.press('resume');
      await driver.wait(2000);
      expect(commands()).toEqual([OVERWRITE_SHOT_TIME, ...MOVE2_STARTED, STOP]);
    });

    test('is read on after "Resume", with the temperature from before its shot', async () => {
      await startEspresso({ machine: new Move2Stub() });
      await driver.wait(5000);
      await driver.press('finish');
      const { length } = pressures();
      await driver.press('resume');
      await driver.wait(2000);
      expect(pressures().length).toBe(length + 20);
      expect(new Set(temperatures())).toEqual(new Set([93]));

      await driver.press('finish');
      await driver.wait(2000);
      expect(pressures().length).toBe(length + 20);
    });

    test('brews twice in one connection, each time from its own temperature', async () => {
      const machine = new Move2Stub({ stopAtWeight: 36 });
      const scale = new RecordedScale();
      await startEspresso({ machine, scale });
      await driver.play(stopAtWeight);
      const first = inNumbers(driver.result().flow);
      expect(new Set(temperatures())).toEqual(new Set([93]));
      scale.put({ brew: 0 });
      machine.celsius = 90;
      await driver.press('reset');
      expect(inNumbers(driver.result().flow)).toEqual({});

      await driver.press('start');
      await driver.play(stopAtWeight);

      const second = driver.result();
      expect(second.toMachine.at(-1)).toEqual([33060, STOP]);
      expect(commands()).toEqual([
        OVERWRITE_SHOT_TIME,
        ...MOVE2_STARTED,
        STOP,
        ...MOVE2_STARTED,
        STOP,
      ]);
      expect(machine.connects).toBe(1);
      const { weight, temperature, pressure } = inNumbers(second.flow);
      expect(weight).toEqual(first.weight);
      // It reports at other moments of this shot than of the first one.
      expect([temperature[0], pressure[0]]).toEqual([
        first.temperature[0],
        first.pressure[0],
      ]);
      expect(new Set(temperatures())).toEqual(new Set([90]));
    });

    describe('that is lost during the brew', () => {
      const reconnected =
        'PREPARATION_DEVICE.TYPE_MOVE2.RECONNECTION_COULD_BE_ESTABLISHED';
      /** A shot whose machine is away between the two seconds. */
      const interrupted = async (
        machine: Move2Stub,
        from: number,
        to: number,
      ) => {
        await startEspresso({ machine });
        await driver.play(stopAtWeight, { to: from * 1000 });
        machine.goAway();
        await driver.play(stopAtWeight, { from: from * 1000, to: to * 1000 });
        machine.comeBack();
      };

      for (const phone of ['android', 'ios'] as const) {
        it(`comes back by itself and is stopped at the weight all the same (${phone})`, async () => {
          const machine = new Move2Stub({ phone, stopAtWeight: 36 });
          await interrupted(machine, 10, 11);
          await driver.play(stopAtWeight, { from: 11_000 });

          expect(received().at(-1)).toEqual([33060, STOP]);
          expect(driver.result().messages).toEqual([
            INTERRUPTED,
            reconnected,
            'PREPARATION_DEVICE.TYPE_MOVE2.SHOT_ENDED',
          ]);
          expect(phase()).toBe('done');
          expect(driver.result().brew.brew_time).toBe(37);
        });
      }

      it('is said to be away once, and asked for again every few seconds until it answers', async () => {
        const machine = new Move2Stub();
        await startEspresso({ machine });
        await driver.wait(5000);
        machine.goAway();
        await driver.wait(20_000);
        expect(machine.connects).toBe(4);
        expect(driver.result().messages).toEqual([INTERRUPTED]);

        machine.comeBack();
        await driver.wait(10_000);
        expect(driver.result().messages).toEqual([INTERRUPTED, reconnected]);
        const { connects } = machine;
        await driver.wait(10_000);
        expect(machine.connects).toBe(connects);
      });

      test('goes on with the pressure once it is back on an iPhone', async () => {
        const machine = new Move2Stub({ phone: 'ios' });
        await interrupted(machine, 1, 2);
        await driver.play(stopAtWeight, { from: 2000, to: 8000 });
        expect(pressures().at(-1)).toBe(9);
        expect(commands().at(-1)).toBe(OVERWRITE_SHOT_TIME);
      });

      itKnownWrong(
        'goes on with the pressure once it is back on Android',
        'the plugin tells nobody there that a lost connection ended the notifications, so the driver does not start them again',
        async () => {
          const machine = new Move2Stub();
          await interrupted(machine, 1, 2);
          await driver.play(stopAtWeight, { from: 2000, to: 8000 });
          expect(pressures().at(-1)).toBe(9);
        },
      );

      it('is said to be away only while a brew runs', async () => {
        const machine = new Move2Stub();
        await startEspresso({ machine, scale: undefined });
        await driver.wait(2000);
        await driver.press('finish');
        machine.goAway();
        await driver.wait(3000);
        expect(driver.result().messages).toEqual([]);
      });

      test('adds no pressure to the graph meanwhile', async () => {
        const machine = new Move2Stub();
        await startEspresso({ machine });
        await driver.wait(2000);
        machine.goAway();
        const { length } = pressures();
        await driver.wait(1000);
        expect(pressures().length).toBe(length);
      });

      it('says that a stop at the weight did not get through', async () => {
        const machine = new Move2Stub({ stopAtWeight: 36 });
        await startEspresso({ machine });
        await driver.play(stopAtWeight, { to: 30_000 });
        machine.goAway();
        await driver.play(stopAtWeight, { from: 30_000, to: 36_000 });

        expect(driver.result().messages).toEqual([
          INTERRUPTED,
          'PREPARATION_DEVICE.SHOT_STOP_FAILED',
        ]);
        expect(commands()).toEqual([OVERWRITE_SHOT_TIME, ...MOVE2_STARTED]);
      });

      it('says that the stop with "Done" did not get through also where the brew is saved and its form closed by then', async () => {
        const machine = new Move2Stub();
        await startEspresso({ machine });
        await driver.wait(5000);
        machine.writeSlowly(3000);
        machine.refuseCommands();
        await driver.press('finish');
        await driver.press('save');
        expect(driver.result().closed).toBeTrue();
        const { messages } = driver.result();
        await driver.wait(3000);

        expect(driver.result().messages).toEqual([
          ...messages,
          'PREPARATION_DEVICE.SHOT_STOP_FAILED',
        ]);
      });

      it('is stopped with "Done" after a stop at the weight that did not get through', async () => {
        const machine = new Move2Stub({ stopAtWeight: 36 });
        await startEspresso({ machine });
        await driver.play(stopAtWeight, { to: 33_000 });
        machine.refuseCommands();
        await driver.play(stopAtWeight, { from: 33_000, to: 33_500 });
        const failed = 'PREPARATION_DEVICE.SHOT_STOP_FAILED';
        expect(driver.result().messages).toEqual([failed]);
        await driver.press('finish');
        expect(driver.result().messages).toEqual([failed, failed]);

        await driver.press('resume');
        machine.takeCommands();
        await driver.press('finish');
        expect(commands().at(-1)).toBe(STOP);
        expect(driver.result().messages.length).toBe(2);
      });

      it('is stopped with "Done" also when the stop at the weight fails only after that', async () => {
        const machine = new Move2Stub({ stopAtWeight: 36 });
        await startEspresso({ machine });
        await driver.play(stopAtWeight, { to: 30_000 });
        machine.writeSlowly(3000);
        machine.refuseCommands();
        await driver.play(stopAtWeight, { from: 30_000, to: 34_000 });
        await driver.press('finish');
        expect(driver.result().messages).toEqual([]);

        await driver.wait(2500);
        const failed = ['PREPARATION_DEVICE.SHOT_STOP_FAILED'];
        expect(driver.result().messages).toEqual(failed);
        machine.takeCommands();
        await driver.wait(3000);
        expect(received().at(-1)).toEqual([39_060, STOP]);
        expect(driver.result().messages).toEqual(failed);
      });
    });

    describe('that is not found yet when the form is left', () => {
      let machine: Move2Stub;
      let left: ReturnType<BrewSessionDriver['result']>;

      beforeEach(async () => {
        machine = new Move2Stub({ foundAfter: 5000 });
        await openEspresso({ machine, unanswered: true, dose: undefined });
        await driver.leave();
        left = driver.result();
        await driver.wait(15_000);
      });

      test('is connected to no more', () => {
        expect(machine.connects).toBe(0);
        expect(commands()).toEqual([]);
      });

      test('lets the brew use no other device afterwards', () => {
        expect(driver.result().toScale).toEqual(left.toScale);
      });

      test('is not told to be missing afterwards', () => {
        expect(driver.result().messages).toEqual(left.messages);
      });
    });

    for (const [when, begins] of [
      ['before a brew', () => driver.wait(0)],
      ['in the middle of a shot', () => driver.press('start')],
    ] as const) {
      test(`is let go once when the form is left ${when}`, async () => {
        const letGo = spyOn(Move2Device.prototype, 'destroy').and.callThrough();
        await openEspresso({ machine: new Move2Stub() });
        await begins();
        await driver.leave();
        await driver.wait(3000);
        expect(letGo).toHaveBeenCalledTimes(1);
        expect(commands().at(-1)).toBe(LEAVE_SHOT_TIME);
      });
    }

    test('is let go, not stopped, when the form is left in the middle of a shot', async () => {
      const machine = new Move2Stub({ stopAtWeight: 36 });
      await startEspresso({ machine });
      await driver.play(stopAtWeight, { to: 20_000 });
      await driver.leave();
      const left = driver.result();
      expect(commands()).toEqual([
        OVERWRITE_SHOT_TIME,
        ...MOVE2_STARTED,
        LEAVE_SHOT_TIME,
      ]);

      await driver.play(stopAtWeight, { from: 20_000 });
      await driver.wait(5000);
      expect(driver.result()).toEqual(left);
      expect(machine.connects).toBe(1);
      expect(driver.running()).toEqual([]);
    });
  });
});
