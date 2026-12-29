import { SCALE_TIMER_COMMAND } from '../../classes/devices/bluetoothDevice';
import { itKnownWrong } from '../../test-utils/known-wrong';
import { useBaristaMode } from './barista-mode';
import { weighed } from './brew-in-numbers';
import { INTERRUPTED, SHOT_STARTED, STOP_P1 } from './machine-stubs';
import { RecordedPressure, RecordedScale, SET_BACK } from './recorded-devices';
import fastShot from './recordings/fast-shot.json';
import stopAtWeight from './recordings/stop-at-weight.json';
import { twoScales } from './two-scales';

/** Shots of the barista mode in which a device is lost, and with devices that have no part in them. */
describe('A barista shot', () => {
  const open = useBaristaMode();

  describe('whose scale is lost', () => {
    /** The scale is lost after twenty seconds and stays away; the machine ends the shot after forty. */
    const withoutItsScale = async () => {
      const { driver, machine } = await open();
      machine.pressProgram(1);
      await driver.play(stopAtWeight, { to: 20_000 });
      const last = driver.result().flow.weight.at(-1).actual_weight;
      await driver.disconnectScale();
      await driver.wait(20_000);
      const { length: storedBefore } = driver.result().shots;
      machine.endShot();
      await driver.wait(500);
      return { driver, last, storedBefore };
    };

    it('is stopped by nothing, ends with the machine and keeps the last weight it had', async () => {
      const { driver, last, storedBefore } = await withoutItsScale();
      expect(storedBefore).withContext('before the machine ended').toBe(0);
      const { shots, toMachine, machine, said } = driver.result();
      expect(shots.map(({ brew, flow }) => [brew, flow.weight.length])).toEqual(
        [
          [
            jasmine.objectContaining({
              brew_time: 39,
              brew_beverage_quantity: last,
              stopped_by_weight: false,
            }),
            199,
          ],
        ],
      );
      expect(toMachine).toEqual([]);
      expect(machine).toEqual({ stopAtWeightP1: 36 });
      expect(driver.barista.connections().scale).toBeFalse();
      expect(said).toEqual(['PAGE_SETTINGS_TAB_BLUETOOTH_SCALE: DISCONNECTED']);
    });

    it('leaves another one alone that connects meanwhile, where two are set up', async () => {
      const { driver, machine } = await open({
        settings: twoScales({ espresso: 'scale', filter: 'other' }),
      });
      machine.pressProgram(1);
      await driver.wait(1500);
      await driver.disconnectScale();
      const other = new RecordedScale('other');
      other.put({ vessel: 250 });
      await driver.connectScale(other);
      await driver.wait(3000);
      expect(other.commands).toEqual([]);
    });

    it('ends with the machine also when another one has connected, which weighs the next shot', async () => {
      const { driver, machine } = await open({
        settings: twoScales({ espresso: 'scale', filter: 'other' }),
      });
      machine.pressProgram(1);
      await driver.play(stopAtWeight, { to: 20_000 });
      const last = driver.result().flow.weight.at(-1).actual_weight;
      await driver.disconnectScale();
      await driver.connectScale(new RecordedScale('other'));
      await driver.wait(20_000);
      expect(driver.result().shots).toEqual([]);
      machine.endShot();
      await driver.wait(3000);
      expect(driver.result().shots.map(({ brew }) => brew)).toEqual([
        jasmine.objectContaining({
          brew_time: 39,
          brew_beverage_quantity: last,
        }),
      ]);

      machine.pressProgram(1);
      await driver.play(stopAtWeight);
      expect(driver.result().toMachine).toEqual([[33060, STOP_P1]]);
    });

    it('goes on untared once it is back, and is stopped once at its weight', async () => {
      const { driver, machine, scale } = await open();
      machine.pressProgram(1);
      await driver.play(stopAtWeight, { to: 20_000 });
      await driver.disconnectScale();
      await driver.wait(1500);
      await driver.connectScale(scale.connectedAgain());
      expect(driver.barista.connections().scale).toBeTrue();
      await driver.play(stopAtWeight, { from: 21_500 });
      await driver.wait(3000);

      const { shots, toMachine, toScale } = driver.result();
      expect(toMachine).toEqual([[33060, STOP_P1]]);
      expect(toScale).toEqual([...SET_BACK, 'START', 'STOP', ...SET_BACK]);
      expect(shots.map(({ brew }) => brew)).toEqual([
        jasmine.objectContaining({
          brew_time: 37,
          brew_beverage_quantity: 35.9,
        }),
      ]);
    });

    it('takes a weight that lies more than five grams above the last one a second after it is back', async () => {
      const { driver, machine, scale } = await open();
      machine.pressProgram(1);
      await driver.play(stopAtWeight, { to: 20_000 });
      const { weight: before } = driver.result().flow;
      await driver.disconnectScale();
      await driver.wait(6000);
      await driver.connectScale(scale.connectedAgain());
      await driver.play(stopAtWeight, { from: 26_000, to: 30_000 });

      const after = driver.result().flow.weight.slice(before.length);
      expect(after.length).toBeGreaterThan(30);
      const held = before.at(-1).actual_weight;
      const taken = after.findIndex(
        ({ actual_weight }) => actual_weight > held,
      );
      expect(taken).toBeGreaterThanOrEqual(10);
      expect(taken).toBeLessThan(15);
      expect(after.at(-1).actual_weight).toBeGreaterThan(held + 5);
      expect(driver.result().toMachine).toEqual([]);
    });

    it('teaches no lag when that happens while the coffee still drips', async () => {
      const { driver, machine } = await open();
      machine.pressProgram(1);
      await driver.play(stopAtWeight, { to: 33_300 });
      await driver.disconnectScale();
      await driver.wait(5000);
      expect(driver.result().shots.length).toBe(1);
      expect(driver.result().machine).toEqual({ stopAtWeightP1: 36 });
    });
  });

  describe('whose machine is lost', () => {
    /** The machine is lost after thirty seconds and ends the shot meanwhile. */
    const withoutItsMachine = async () => {
      const barista = await open({ stored: {} });
      const { driver, machine } = barista;
      driver.answerQuestions('no');
      machine.pressProgram(4);
      await driver.play(stopAtWeight, { to: 30_000 });
      machine.dropSocket();
      machine.endShot();
      await driver.play(stopAtWeight, { from: 30_000 });
      return barista;
    };
    /** The app has looked for the machine, asked and got a no; what it asks later gets a yes. */
    const givenUp = async () => {
      const barista = await withoutItsMachine();
      await barista.driver.wait(15_000);
      barista.driver.answerQuestions('yes');
      return barista;
    };

    it('ends once the app has found it again', async () => {
      const { driver, machine } = await withoutItsMachine();
      expect(driver.result().shots).toEqual([]);
      machine.takeSockets();
      await driver.wait(5000);
      expect(driver.result().shots.map(({ brew }) => brew)).toEqual([
        jasmine.objectContaining({
          pressure_profile: 'M',
          brew_beverage_quantity: 35.9,
        }),
      ]);
    });

    it('ends with the cup also when that happens only after its program', async () => {
      const { driver, machine } = await open({
        stored: {},
        settings: { bluetooth_scale_espresso_stop_on_no_weight_change: false },
        // Once the shot is over, the app looks for the machine again.
        unseen: [jasmine.stringContaining('could not connect')],
      });
      driver.answerQuestions('no');
      // It drips on after the program, until the cup is taken away.
      const dripping = weighed(47, (second) =>
        second < 46 ? Math.min(1.2 * second, 24 + second / 2) : -80,
      );
      machine.pressProgram(4);
      await driver.play(dripping, { to: 33_000 });
      machine.endShot();
      await driver.play(dripping, { from: 33_000, to: 36_000 });
      machine.dropSocket();
      await driver.play(dripping, { from: 36_000, to: 46_000 });
      expect(driver.result().shots).toEqual([]);
      await driver.play(dripping, { from: 46_000 });
      await driver.wait(1000);
      expect(driver.result().shots.length).toBe(1);
      expect(driver.result().toMachine).toEqual([]);
    });

    it('is told so, but not between two shots, when the page shows it', async () => {
      const { driver, machine } = await open();
      const drop = async () => {
        machine.dropSocket();
        await driver.wait(1000);
        machine.takeSockets();
        await driver.wait(2000);
      };
      await drop();
      expect(driver.result().messages).toEqual([]);
      machine.pressProgram(1);
      await driver.play(fastShot, { to: 2000 });
      await drop();
      expect(driver.result().messages).toEqual([SHOT_STARTED, INTERRUPTED]);
    });

    it('is no other shot once it was stopped with the button of the scale', async () => {
      const { driver, machine, scale } = await open({
        unseen: [
          jasmine.stringContaining('could not connect'),
          jasmine.stringContaining('Stop not sent'),
        ],
      });
      driver.answerQuestions('no');
      machine.pressProgram(1);
      await driver.play(fastShot, { to: 5000 });
      machine.dropSocket();
      await driver.wait(1000);
      scale.pressButton(SCALE_TIMER_COMMAND.STOP);
      await driver.wait(10_000);

      const { shots, messages, brew } = driver.result();
      expect(shots.length).toBe(1);
      expect(messages.filter((key) => key === SHOT_STARTED).length).toBe(1);
      expect(brew.brew_time).toBe(0);
    });

    it('ends once a tap has connected it again', async () => {
      const { driver, machine } = await givenUp();
      expect(driver.barista.connections().machine).toBeFalse();
      expect(driver.result().shots).toEqual([]);
      machine.takeSockets();
      await driver.barista.connectMachineAgain();
      await driver.wait(3000);

      const { shots, said } = driver.result();
      expect(shots.map(({ brew }) => brew.brew_beverage_quantity)).toEqual([
        35.9,
      ]);
      expect(driver.barista.connections().machine).toBeTrue();
      expect(said).toEqual([
        'PREPARATION_DEVICE_CONNECTION: DISCONNECTED',
        'PREPARATION_DEVICE_CONNECTION: CONNECTED',
      ]);
    });

    itKnownWrong(
      'is stored also when the machine stays away',
      'its time runs on for ever, and it is gone with the page',
      async () => {
        const { driver } = await givenUp();
        await driver.leave();
        expect(driver.result().shots.length).toBe(1);
      },
    );
  });

  describe('that is stopped with the button of the scale', () => {
    const stoppedWith = async (button: SCALE_TIMER_COMMAND | null) => {
      const { driver, machine, scale } = await open();
      machine.pressProgram(1);
      await driver.play(stopAtWeight, { to: 20_000 });
      scale.pressButton(button);
      await driver.wait(10_000);
      return driver.result();
    };

    it('stops the machine as well', async () => {
      const { toMachine } = await stoppedWith(SCALE_TIMER_COMMAND.STOP);
      expect(toMachine).toEqual([[20_000, STOP_P1]]);
    });

    it('stops it also where the scale has only one button', async () => {
      const { toMachine, shots } = await stoppedWith(null);
      expect(toMachine).toEqual([[20_000, STOP_P1]]);
      expect(shots.length).toBe(1);
    });

    it('is stored once', async () => {
      const { shots } = await stoppedWith(SCALE_TIMER_COMMAND.STOP);
      expect(shots.length).toBe(1);
    });
  });

  for (const [name, button] of [
    ['the start button', SCALE_TIMER_COMMAND.START],
    ['the only button', null],
  ] as const) {
    it(`does not begin with ${name} of the scale, which starts no clock, says nothing and stores nothing`, async () => {
      const { driver, machine, scale } = await open();
      scale.pressButton(button);
      await driver.play(weighed(10, (second) => 3 * second));
      await driver.wait(5000);
      const { brew, flow, shots, messages, said, toMachine, toScale } =
        driver.result();
      expect([brew.brew_time, flow.weight]).toEqual([0, []]);
      expect({ shots, messages, said, toMachine }).toEqual({
        shots: [],
        messages: [],
        said: [],
        toMachine: [],
      });
      expect(toScale).toEqual(SET_BACK);

      scale.put({ brew: 0 });
      machine.pressProgram(1);
      await driver.play(stopAtWeight);
      await driver.wait(3000);
      expect(driver.result().shots.length).toBe(1);
      expect(driver.result().toMachine).toEqual([[33_060, STOP_P1]]);
    });
  }

  it('is stored once when the only button of a scale is pressed right after it', async () => {
    const { driver, machine, scale } = await open();
    machine.pressProgram(1);
    await driver.play(fastShot);
    scale.pressButton(null);
    await driver.wait(5000);
    expect(driver.result().shots.length).toBe(1);
  });

  itKnownWrong(
    'teaches no lag when the scale is tared by hand while the coffee still drips',
    'the 0 g after it count as the end of the shot',
    async () => {
      const { driver, machine, scale } = await open();
      machine.pressProgram(1);
      await driver.play(stopAtWeight, { to: 34_500 });
      scale.tareByHand();
      await driver.wait(5000);
      expect(driver.result().machine).toEqual({ stopAtWeightP1: 36 });
    },
  );

  describe('beside a pressure sensor', () => {
    const sensor = () => {
      const pressure = new RecordedPressure();
      pressure.put(4.2);
      return pressure;
    };

    it('is recorded with the pressure of the machine alone', async () => {
      const { driver, machine } = await open({ pressure: sensor() });
      machine.pressProgram(1);
      await driver.wait(10_000);
      const bars = driver
        .result()
        .flow.pressureFlow.map(({ actual_pressure }) => actual_pressure);
      expect(bars).not.toContain(4.2);
    });

    it('is recorded so as well when the machine was out of reach before it', async () => {
      const { driver, machine, scale } = await open({
        pressure: sensor(),
        unseen: [jasmine.stringContaining('could not connect')],
      });
      driver.answerQuestions('no');
      machine.pressProgram(1);
      await driver.wait(5000);
      machine.dropSocket();
      machine.endShot();
      await driver.wait(1000);
      // The page looks for the next shot then, and does not reach the machine.
      scale.pressButton(SCALE_TIMER_COMMAND.STOP);
      await driver.wait(3000);
      machine.takeSockets();
      await driver.wait(5000);

      machine.pressProgram(1);
      await driver.wait(10_000);
      const bars = driver
        .result()
        .flow.pressureFlow.map(({ actual_pressure }) => actual_pressure);
      expect(bars.length).toBeGreaterThan(90);
      expect(bars).not.toContain(4.2);
    });

    it('begins with the machine alone', async () => {
      const { driver } = await open({
        pressure: sensor(),
        settings: { pressure_threshold_active: true },
      });
      await driver.wait(3000);
      expect(driver.result().brew.brew_time).toBe(0);
    });
  });
});
