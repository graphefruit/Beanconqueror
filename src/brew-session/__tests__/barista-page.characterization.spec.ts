import { SCALE_TIMER_COMMAND } from '../../classes/devices/bluetoothDevice';
import { itKnownWrong } from '../../test-utils/known-wrong';
import { BaristaSetup, useBaristaMode } from './barista-mode';
import { ENDS_WHEN_DRY } from './brew-session-driver';
import { SHOT_ENDED, SHOT_STARTED, stopOf } from './machine-stubs';
import { RecordedScale, SET_BACK } from './recorded-devices';
import fastShot from './recordings/fast-shot.json';
import stopAtWeight from './recordings/stop-at-weight.json';
import { twoScales } from './two-scales';

/** The page of the barista mode, as whoever stands at the machine opens, reads and leaves it. */
describe('The page of the barista mode', () => {
  const open = useBaristaMode();
  /** The app has never been connected to a scale. */
  const NO_SCALE_SET_UP: BaristaSetup = {
    scale: null,
    settings: { ...ENDS_WHEN_DRY, scale_id: '' },
  };

  it('opens without a word while its scale is only away', async () => {
    const { driver } = await open({ scale: null });
    await driver.wait(10_000);

    const { messages, dialogs } = driver.result();
    expect([messages, dialogs]).toEqual([[], []]);
    expect(driver.barista.connections()).toEqual({
      machine: true,
      scale: false,
    });
  });

  it('opens nothing by itself where no scale is set up', async () => {
    const { driver } = await open(NO_SCALE_SET_UP);
    await driver.wait(10_000);
    const { messages, dialogs } = driver.result();
    expect([messages, dialogs]).toEqual([[], []]);
  });

  it('looks for a scale with a tap where none is set up', async () => {
    const { driver } = await open(NO_SCALE_SET_UP);
    await driver.barista.lookForScale();
    const { messages, dialogs } = driver.result();
    expect([messages, dialogs]).toEqual([
      [],
      ['bluetooth-device-chooser-popover'],
    ]);
  });

  it('offers to look for one also while the machine is away', async () => {
    const { driver } = await open({
      ...NO_SCALE_SET_UP,
      machineAway: true,
      unseen: [jasmine.stringContaining('Error in deviceConnected()')],
    });
    await driver.wait(1000);
    expect(driver.barista.connections()).toEqual({
      machine: false,
      scale: false,
    });
    expect(driver.barista.offersScale()).toBeTrue();
  });

  it('offers no search while the one it knows is away, as the app looks for that by itself', async () => {
    const { driver } = await open({ scale: null });
    await driver.wait(1000);
    expect(driver.barista.offersScale()).toBeFalse();
  });

  it('weighs the next shot with a scale that is connected only then, where none was set up', async () => {
    const { driver, pull } = await open(NO_SCALE_SET_UP);
    expect(driver.barista.connections().scale).toBeFalse();
    await driver.barista.lookForScale();
    await driver.connectScale(new RecordedScale());
    expect(driver.barista.connections().scale).toBeTrue();
    expect(driver.barista.offersScale()).toBeFalse();
    await pull(1, fastShot);
    expect(
      driver.result().shots.map(({ brew }) => brew.brew_beverage_quantity),
    ).toEqual([35.7]);
  });

  it('looks for the scale for espresso where another one is set up for filter', async () => {
    const { driver } = await open({
      scale: null,
      settings: {
        scale_id: 'pour-over',
        ...twoScales({ espresso: 'machine', filter: 'pour-over' }),
      },
    });
    expect(driver.result().scalesLookedFor).toEqual(['machine']);
  });

  it('keeps the screen of the phone on until it is left, also with the setting for that off', async () => {
    const { driver } = await open({ settings: { wake_lock: false } });
    expect(driver.result().screenStaysOn).withContext('open').toBeTrue();
    await driver.leave();
    expect(driver.result().screenStaysOn).withContext('left').toBeFalse();
  });

  it('opens the Bluetooth devices from its menu', async () => {
    const { driver } = await open();
    await driver.barista.openDeviceMenu();
    expect(driver.result().dialogs).toEqual([
      'settings-popover-bluetooth-actions',
    ]);
  });

  it('shows the weight of each program, keeps one that is typed and stops the next shot at it', async () => {
    const stored = { stopAtWeightP1: 36, stopAtWeightP3: 40.5 };
    const { driver, pull } = await open({ stored });
    expect(driver.barista.weights()).toEqual({ P1: 36, P2: 0, P3: 40.5, M: 0 });

    await driver.barista.typeWeight('P2', 32);
    expect(driver.result().machine).toEqual({ ...stored, stopAtWeightP2: 32 });
    await pull(2, stopAtWeight);
    const { toMachine, shots } = driver.result();
    expect(toMachine).toEqual([[30778, stopOf(2)]]);
    expect(shots[0].brew.desired_beverage_quantity).toBe(32);
  });

  it('stops the next shot at the weight that was set on the page of the machine', async () => {
    const { driver, pull } = await open();
    await driver.openMachinePage();
    await driver.setProgram('P1', { weight: 30 });
    await driver.closeMachinePage();
    expect(driver.barista.weights().P1).toBe(30);

    await pull(1, stopAtWeight);
    expect(driver.result().toMachine).toEqual([[29788, stopOf(1)]]);
  });

  it('shows how much water each program is set to at the machine, but none for the manual one', async () => {
    const { driver } = await open();
    await driver.wait(10_000);
    expect(driver.barista.volumes()).toEqual({
      P1: 40,
      P2: 60,
      P3: 80,
      M: undefined,
    });
  });

  it('marks the program that runs until the shot is over', async () => {
    const { driver, machine } = await open({ stored: { stopAtWeightP3: 36 } });
    expect(driver.barista.runningProgram()).toBeUndefined();
    machine.pressProgram(3);
    await driver.play(fastShot, { to: 5000 });
    expect(driver.barista.runningProgram()).toBe('P3');
    await driver.play(fastShot, { from: 5000 });
    expect(driver.barista.runningProgram()).toBeUndefined();
  });

  it('marks the program that runs also without a scale', async () => {
    const { driver, machine } = await open({ scale: null });
    machine.pressProgram(1);
    await driver.wait(3000);
    expect(driver.barista.runningProgram()).toBe('P1');
  });

  it('stops the shot that is thrown away with the button of the scale, and marks its program no more', async () => {
    const { driver, machine, scale } = await open();
    driver.answerQuestions('yes');
    machine.pressProgram(1);
    await driver.play(fastShot, { to: 5000 });
    expect(driver.barista.runningProgram()).toBe('P1');
    scale.pressButton(SCALE_TIMER_COMMAND.RESET);
    await driver.wait(3000);
    expect(driver.result().toMachine.map(([, command]) => command)).toEqual([
      stopOf(1),
    ]);
    expect(machine.brews).toBeFalse();
    expect(driver.barista.runningProgram()).toBeUndefined();
  });

  it('tares its scale once for a shot, stops it once and stores it once', async () => {
    const { driver, scale, pull } = await open();
    scale.put({ vessel: 84 });
    await driver.wait(500);
    const before = driver.result().toScale.length;
    await pull(1, fastShot);

    const { shots, toScale, toMachine } = driver.result();
    expect(shots.length).toBe(1);
    expect(toMachine.length).toBe(1);
    expect(toScale.slice(before)).toEqual([
      'TARE',
      'START',
      'STOP',
      ...SET_BACK,
    ]);
  });

  it('shows the values of the last shot, and none before the first', async () => {
    const { driver, pull } = await open();
    expect(driver.barista.lastShot()).toBeUndefined();
    await pull(1, stopAtWeight);
    expect(driver.barista.lastShot()).toEqual({
      program: 'P1',
      grams: 35.9,
      gramsPerSecond: 1.25,
      seconds: 37,
      millilitres: 78.5,
    });
  });

  it('shows the graph and what is measured only once that is asked for, also in the middle of a shot', async () => {
    const { driver, machine } = await open();
    machine.pressProgram(1);
    await driver.play(stopAtWeight, { to: 15_000 });
    expect(driver.barista.liveWeight()).toBeUndefined();

    await driver.barista.toggleGraph();
    await driver.play(stopAtWeight, { from: 15_000, to: 20_000 });
    expect(driver.barista.liveWeight()).toMatch(/^\d+(\.\d+)? g$/);

    await driver.barista.toggleGraph();
    expect(driver.barista.liveWeight()).toBeUndefined();
  });

  describe('with a long press on the machine', () => {
    it('tells what the machine reported last and the lag of each program, until the next one', async () => {
      const { driver, machine } = await open({
        stored: { residualLagTimeP1: 0.8, residualLagTimeM: 1.4 },
      });
      machine.wifiSignal = -60;
      await driver.wait(10_000);
      expect(driver.barista.diagnosis()).toBeUndefined();

      await driver.barista.toggleDiagnosis();
      expect(driver.barista.diagnosis()).toEqual({
        lastContact: new Date(2026, 0, 15, 8, 0, 12).toLocaleTimeString(),
        temperature: '93',
        pressure: '0',
        wifi: '-60',
        lags: { P1: '0.8', P2: '0.9', P3: '0.9', M: '1.4' },
      });
      // A long press is no tap: the page of the machine stays closed.
      expect(driver.result().dialogs).toEqual([]);

      await driver.barista.toggleDiagnosis();
      expect(driver.barista.diagnosis()).toBeUndefined();
    });

    it('tells the lag a shot has just taught', async () => {
      const { driver, pull } = await open();
      await driver.wait(5000);
      await driver.barista.toggleDiagnosis();
      expect(driver.barista.diagnosis().lags.P1).toBe('0.9');
      await pull(1, stopAtWeight);
      expect(driver.barista.diagnosis().lags.P1).toBe('0.85');
    });

    /** What it tells of a machine that has not answered since the page was opened. */
    const ofAMachineThatIsAway = async () => {
      const { driver } = await open({
        stored: { residualLagTimeP1: 0.8 },
        machineAway: true,
        unseen: [jasmine.stringContaining('Error in deviceConnected()')],
      });
      await driver.wait(10_000);
      await driver.barista.toggleDiagnosis();
      return driver.barista.diagnosis();
    };

    itKnownWrong(
      'tells with a dash that a machine that is away has reported nothing',
      'the places stay empty',
      async () => {
        const { lastContact, temperature, pressure } =
          await ofAMachineThatIsAway();
        const none = jasmine.stringMatching(/^[-–]$/);
        expect([lastContact, temperature, pressure]).toEqual([
          none,
          none,
          none,
        ]);
      },
    );

    itKnownWrong(
      'tells the lags the app has learned also while the machine is away',
      'these places stay empty too',
      async () => {
        expect((await ofAMachineThatIsAway()).lags.P1).toBe('0.8');
      },
    );
  });

  itKnownWrong(
    'asks before it is left in the middle of a shot, which goes on to its end with "no"',
    'goes without a word, and the shot is lost',
    async () => {
      const { driver, machine } = await open();
      const asked = () => {
        const { messages, dialogs } = driver.result();
        return messages.length + dialogs.length;
      };
      machine.pressProgram(1);
      await driver.play(stopAtWeight, { to: 20_000 });
      const before = asked();
      driver.answerQuestions('no');
      await driver.leave();
      const questions = asked() - before;

      await driver.play(stopAtWeight, { from: 20_000 });
      await driver.wait(3000);
      const grams = driver
        .result()
        .shots.map(({ brew }) => brew.brew_beverage_quantity);
      expect({ questions, grams }).toEqual({ questions: 1, grams: [35.9] });
    },
  );

  describe('once it is left', () => {
    it('has given the machine back and leaves the scale alone', async () => {
      const { driver, machine, pull } = await open();
      await pull(1, fastShot);
      const { toScale } = driver.result();
      await driver.leave();
      expect(machine.connected).toBeFalse();
      await driver.wait(10_000);
      expect(driver.result().toScale).toEqual(toScale);
      expect(driver.running()).toEqual([]);
    });

    it('has stored a shot that had only just ended, and does not set the scale back for another one', async () => {
      const { driver, machine } = await open();
      machine.pressProgram(1);
      await driver.play(fastShot);
      await driver.leave();
      await driver.wait(5000);

      const { shots, toScale, messages } = driver.result();
      expect(shots.map(({ brew }) => brew.brew_beverage_quantity)).toEqual([
        35.7,
      ]);
      expect(toScale).toEqual([...SET_BACK, 'START', 'STOP']);
      expect(messages).toEqual([SHOT_STARTED, SHOT_ENDED]);
      expect(driver.running()).toEqual([]);
    });
  });
});
