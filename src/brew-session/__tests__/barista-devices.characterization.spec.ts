import { SCALE_TIMER_COMMAND } from '../../classes/devices/bluetoothDevice';
import { itKnownWrong } from '../../test-utils/known-wrong';
import { useBaristaMode } from './barista-mode';
import { STOP_P1 } from './machine-stubs';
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

    it('takes no weight that lies more than five grams above the last one once it is back', async () => {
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
      expect(new Set(after.map(({ actual_weight }) => actual_weight))).toEqual(
        new Set([before.at(-1).actual_weight]),
      );
    });

    itKnownWrong(
      'teaches no lag when that happens while the coffee still drips',
      'the last weight before counts as the end of the shot',
      async () => {
        const { driver, machine } = await open();
        machine.pressProgram(1);
        await driver.play(stopAtWeight, { to: 33_300 });
        await driver.disconnectScale();
        await driver.wait(5000);
        expect(driver.result().machine).toEqual({ stopAtWeightP1: 36 });
      },
    );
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
    const stoppedAtTheScale = async () => {
      const { driver, machine, scale } = await open();
      machine.pressProgram(1);
      await driver.play(stopAtWeight, { to: 20_000 });
      scale.pressButton(SCALE_TIMER_COMMAND.STOP);
      await driver.wait(5000);
      return driver.result();
    };

    it('stops the machine as well', async () => {
      const { toMachine } = await stoppedAtTheScale();
      expect(toMachine).toEqual([[20_000, STOP_P1]]);
    });

    itKnownWrong(
      'is stored once',
      'the machine takes a moment to stop, which counts as another shot',
      async () => {
        expect((await stoppedAtTheScale()).shots.length).toBe(1);
      },
    );
  });

  itKnownWrong(
    'is stored once when the only button of a scale is pressed right after it',
    'that starts the recording again, which ends as the same shot',
    async () => {
      const { driver, machine, scale } = await open();
      machine.pressProgram(1);
      await driver.play(fastShot);
      scale.pressButton(null);
      await driver.wait(5000);
      expect(driver.result().shots.length).toBe(1);
    },
  );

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

    itKnownWrong(
      'is recorded with the pressure of the machine alone',
      'the sensor writes into the same curve',
      async () => {
        const { driver, machine } = await open({ pressure: sensor() });
        machine.pressProgram(1);
        await driver.wait(10_000);
        const bars = driver
          .result()
          .flow.pressureFlow.map(({ actual_pressure }) => actual_pressure);
        expect(bars).not.toContain(4.2);
      },
    );

    itKnownWrong(
      'begins with the machine alone',
      'a pressure over the threshold starts the clock without a shot',
      async () => {
        const { driver } = await open({
          pressure: sensor(),
          settings: { pressure_threshold_active: true },
        });
        await driver.wait(3000);
        expect(driver.result().brew.brew_time).toBe(0);
      },
    );
  });
});
