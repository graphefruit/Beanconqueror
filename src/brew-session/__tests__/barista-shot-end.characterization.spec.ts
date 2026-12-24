import { SCALE_TIMER_COMMAND } from '../../classes/devices/bluetoothDevice';
import { ISettings } from '../../interfaces/settings/iSettings';
import { itKnownWrong } from '../../test-utils/known-wrong';
import { OpenBarista, useBaristaMode } from './barista-mode';
import { inNumbers, weighed } from './brew-in-numbers';
import { BrewSessionDriver, ENDS_WHEN_DRY } from './brew-session-driver';
import { SHOT_ENDED, SHOT_STARTED, STOP_P1, stopOf } from './machine-stubs';
import { SET_BACK } from './recorded-devices';
import cupRemoved from './recordings/cup-removed.json';
import fastShot from './recordings/fast-shot.json';
import stopAtWeight from './recordings/stop-at-weight.json';

/** "Stop when the weight no longer changes" is off, as in a new installation. */
const SETTING_OFF: Partial<ISettings> = {
  bluetooth_scale_espresso_stop_on_no_weight_change: false,
};

/**
 * What ends a shot of the barista mode, what is stored of it and when the next
 * one can come. Whole shots with all they record are in
 * barista-shot.characterization.spec.ts.
 */
describe('A barista shot', () => {
  const open = useBaristaMode();

  it('ends once the coffee is dry when the machine ends it short of its weight', async () => {
    const stored = { stopAtWeightP1: 60 };
    const { driver, pull } = await open({ stored });
    await pull(1, stopAtWeight, 33_000);

    const { shots, toMachine, machine, messages } = driver.result();
    expect(shots.map(({ brew }) => brew)).toEqual([
      jasmine.objectContaining({
        pressure_profile: 'P1',
        brew_time: 37,
        brew_beverage_quantity: 35.9,
        desired_beverage_quantity: 60,
        stopped_by_weight: false,
      }),
    ]);
    expect(toMachine).toEqual([]);
    expect(machine).toEqual(stored);
    expect(messages).toEqual([SHOT_STARTED]);
  });

  it('is recorded to its last drop also with the setting off, and teaches the lag from it', async () => {
    const { driver, pull } = await open({ settings: SETTING_OFF });
    await pull(1, stopAtWeight);
    const { shots, toMachine, machine } = driver.result();
    expect(toMachine).toEqual([[33060, STOP_P1]]);
    expect(shots.map(({ brew }) => brew)).toEqual([
      jasmine.objectContaining({
        brew_time: 37,
        brew_beverage_quantity: 35.9,
        stopped_by_weight: true,
      }),
    ]);
    expect(machine).toEqual({ stopAtWeightP1: 36, residualLagTimeP1: 0.85 });
  });

  it('does not end while the machine runs, also when the coffee pauses', async () => {
    const { driver, pull } = await open({ stored: {} });
    const grams = (second: number) =>
      second < 15 ? Math.max(0, second - 5) : Math.max(10, second - 12);
    const recording = weighed(40, (second) => Math.min(20, grams(second)));
    await pull(4, recording, 32_000);
    expect(
      driver.result().shots.map(({ brew }) => brew.brew_beverage_quantity),
    ).toEqual([20]);
  });

  it('ends with the machine where there is no scale', async () => {
    const { driver, machine } = await open({ scale: null });
    machine.pressProgram(1);
    await driver.wait(20_000);
    expect(driver.result().shots).toEqual([]);
    machine.endShot();
    await driver.wait(500);

    const { shots, toMachine, messages } = driver.result();
    expect(shots.map(({ brew }) => brew)).toEqual([
      jasmine.objectContaining({
        pressure_profile: 'P1',
        brew_time: 20,
        brew_beverage_quantity: 0,
        stopped_by_weight: false,
      }),
    ]);
    expect(toMachine).toEqual([]);
    expect(messages).toEqual([
      SHOT_STARTED,
      jasmine.stringMatching(/\.SHOT_ENDED$/),
    ]);
  });

  describe('whose machine is out of reach once it has to stop', () => {
    const STOP_UNSEEN = 'before the stop was confirmed';
    /** The page looks for the next shot after this one. */
    const NOT_FOUND = 'could not connect';
    /** The app stops it in second 33, and by second 36 the coffee is dry. */
    const loseMachine = async (
      ms: number,
      unseen: readonly string[],
      settings = SETTING_OFF,
      ignoresStops = false,
    ) => {
      const opened = await open({
        settings,
        unseen: unseen.map((text) => jasmine.stringContaining(text)),
      });
      opened.machine.ignoresStops = ignoresStops;
      opened.machine.pressProgram(1);
      await opened.driver.play(stopAtWeight, { to: ms });
      opened.machine.dropSocket();
      return opened;
    };
    const stored = (driver: BrewSessionDriver) =>
      driver
        .result()
        .shots.map(({ brew }) => [
          brew.pressure_profile,
          brew.brew_time,
          brew.brew_beverage_quantity,
        ]);

    for (const [name, settings] of [
      ['on', ENDS_WHEN_DRY],
      ['off', SETTING_OFF],
    ] as const) {
      it(`ends with its last drop all the same, with the setting ${name}`, async () => {
        const { driver, machine } = await loseMachine(
          33_300,
          [STOP_UNSEEN, NOT_FOUND],
          settings,
        );
        await driver.play(stopAtWeight, { from: 33_300, to: 35_000 });
        expect(stored(driver)).toEqual([]);
        await driver.play(stopAtWeight, { from: 35_000 });
        expect(stored(driver)).toEqual([['P1', 37, 35.9]]);
        expect(driver.result().toMachine).toEqual([[33060, STOP_P1]]);

        await driver.wait(3000);
        machine.takeSockets();
        await driver.wait(10_000);
        expect(machine.connected).toBeTrue();
        expect(stored(driver).length).withContext('stored once').toBe(1);
      });
    }

    it('ends so as well where its stop has found no connection', async () => {
      const { driver } = await loseMachine(30_000, [
        'Stop not sent',
        NOT_FOUND,
      ]);
      await driver.play(stopAtWeight, { from: 30_000 });
      expect(stored(driver)).toEqual([['P1', 37, 35.9]]);
      expect(driver.result().toMachine).toEqual([]);
      await driver.wait(5000);
    });

    /** After the stop, which the machine may not have taken. */
    const flowsOn = weighed(18, (second) => Math.min(60, 36 + 1.5 * second));

    it('goes on while the coffee flows, as the machine may not have taken the stop', async () => {
      const { driver } = await loseMachine(33_300, [STOP_UNSEEN]);
      await driver.play(flowsOn, { to: 16_000 });
      expect(stored(driver)).toEqual([]);
      await driver.play(flowsOn, { from: 16_000 });
      expect(stored(driver)).toEqual([['P1', 50, 60]]);
    });

    const ENDS: readonly [
      name: string,
      end: (opened: OpenBarista) => Promise<void> | void,
      unseen?: string,
    ][] = [
      ['its cup is lifted', ({ scale }) => scale.put({ vessel: -200 })],
      ['its scale is lost', ({ driver }) => driver.disconnectScale()],
      ['its scale falls silent', ({ scale }) => void (scale.silent = true)],
      [
        'the button of the scale is pressed',
        ({ scale }) => scale.pressButton(SCALE_TIMER_COMMAND.STOP),
        'Stop not sent',
      ],
    ];
    for (const [name, end, ...unseen] of ENDS) {
      it(`is stored once when ${name} while it flows on, also once the machine is back`, async () => {
        const opened = await loseMachine(
          33_300,
          [STOP_UNSEEN, NOT_FOUND, ...unseen],
          SETTING_OFF,
          true,
        );
        const { driver, machine } = opened;
        await driver.play(flowsOn, { to: 1500 });
        await end(opened);
        await driver.play(flowsOn, { from: 1500, to: 9000 });
        const [first, ...others] = stored(driver);
        expect([first[0], others]).toEqual(['P1', []]);

        machine.takeSockets();
        await driver.play(flowsOn, { from: 9000 });
        expect([machine.connected, machine.brews]).toEqual([true, true]);
        machine.endShot();
        await driver.wait(5000);
        expect(stored(driver)).toEqual([first]);
        const { messages } = driver.result();
        expect(messages.filter((key) => key === SHOT_STARTED).length).toBe(1);
      });
    }

    it('is followed by another one also when somebody starts that before the machine is back', async () => {
      const { driver, machine, scale } = await loseMachine(33_300, [
        STOP_UNSEEN,
        NOT_FOUND,
      ]);
      await driver.play(stopAtWeight, { from: 33_300 });
      await driver.wait(3000);
      scale.put({ brew: 0 });
      machine.pressProgram(2);
      await driver.play(fastShot, { to: 2000 });
      machine.takeSockets();
      await driver.play(fastShot, { from: 2000 });
      machine.endShot();
      await driver.wait(5000);
      expect(stored(driver).map(([program]) => program)).toEqual(['P1', 'P2']);
    });
  });

  describe('whose cup is taken away at last', () => {
    /** How many shots are stored when the coffee has long been dry, and once the cup is gone. */
    const storedShots = async (settings: Partial<ISettings>) => {
      const { driver, machine } = await open({ stored: {}, settings });
      machine.pressProgram(4);
      await driver.play(cupRemoved, { to: 33_000 });
      machine.endShot();
      await driver.play(cupRemoved, { from: 33_000, to: 40_000 });
      await driver.wait(6000);
      const dry = driver.result().shots.length;
      await driver.play(cupRemoved, { from: 46_000 });
      await driver.wait(3000);
      return { dry, cupGone: driver.result().shots.length };
    };

    it('has ended before with the setting on', async () => {
      expect(await storedShots(ENDS_WHEN_DRY)).toEqual({ dry: 1, cupGone: 1 });
    });

    it('has ended before also with the setting off', async () => {
      expect(await storedShots(SETTING_OFF)).toEqual({ dry: 1, cupGone: 1 });
    });
  });

  it('is left to the machine by a program without a weight', async () => {
    const { driver, pull } = await open({ stored: { stopAtWeightP2: 36 } });
    await pull(1, stopAtWeight, 36_000);
    expect(driver.result().toMachine).toEqual([]);
    expect(driver.result().messages).toEqual([SHOT_STARTED]);
  });

  for (const [program, name] of [
    [2, 'P2'],
    [3, 'P3'],
    [4, 'M'],
  ] as const) {
    it(`is stored with the name and the weight of ${name}, and teaches the lag of ${name} alone`, async () => {
      const stored = {
        stopAtWeightP1: 20,
        stopAtWeightP2: 21,
        stopAtWeightP3: 22,
        stopAtWeightM: 23,
        [`stopAtWeight${name}`]: 36,
      };
      const { driver, pull } = await open({ stored });
      await pull(program, fastShot);

      const { shots, machine } = driver.result();
      expect(shots.map(({ brew }) => brew)).toEqual([
        jasmine.objectContaining({
          pressure_profile: name,
          desired_beverage_quantity: 36,
          stopped_by_weight: true,
        }),
      ]);
      expect(machine).toEqual({ ...stored, [`residualLagTime${name}`]: 0.85 });
      expect(driver.barista.lastShot().program).toBe(name);
    });
  }

  it('is stored with the program whose weight stopped it, also when another one was begun meanwhile', async () => {
    const stored = { stopAtWeightP1: 20, stopAtWeightP2: 36 };
    const { driver, machine, pull } = await open({ stored });
    machine.pressProgram(1);
    await driver.wait(500);
    await pull(2, fastShot);

    const { shots, machine: kept } = driver.result();
    expect(shots.map(({ brew }) => brew)).toEqual([
      jasmine.objectContaining({
        pressure_profile: 'P1',
        desired_beverage_quantity: 20,
      }),
    ]);
    expect(Object.keys(kept)).not.toContain('residualLagTimeP2');
    expect(driver.barista.lastShot().program).toBe('P1');
  });

  it('counts twice what is in the one of two cups that is on the scale', async () => {
    const { driver, pull } = await open({
      stored: { stopAtWeightP2: 60 },
      settings: {
        ...ENDS_WHEN_DRY,
        bluetooth_scale_espresso_just_one_cup: true,
      },
    });
    await driver.barista.weighOneOfTwoCups();
    await pull(2, stopAtWeight);
    const { shots, toMachine } = driver.result();
    expect(shots[0].brew.brew_beverage_quantity).toBe(71.8);
    expect(toMachine).toEqual([[29788, stopOf(2)]]);
  });

  itKnownWrong(
    'is stored with the temperature the machine brewed with',
    'the shot says 0 °C',
    async () => {
      const { driver, pull } = await open();
      await pull(1, fastShot);
      expect(driver.result().shots[0].brew.brew_temperature).toBe(93);
    },
  );

  it('opens no live view, and is stored without a countdown', async () => {
    const { driver, pull } = await open({
      settings: {
        ...ENDS_WHEN_DRY,
        bluetooth_scale_maximize_on_start_timer: true,
        brew_save_automatic_active: true,
      },
    });
    await pull(1, fastShot);
    const { dialogs, messages, shots } = driver.result();
    expect(dialogs).toEqual([]);
    expect(messages).toEqual([SHOT_STARTED, SHOT_ENDED]);
    expect(shots.length).toBe(1);
  });

  describe('that the machine ended ahead of the app', () => {
    /** The coffee that still drips takes the weight over the target. */
    const endedByTheMachine = async () => {
      const { driver, pull } = await open();
      await pull(1, stopAtWeight, 32_500);
      return driver.result();
    };

    it('is sent no stop, which would start another one', async () => {
      expect((await endedByTheMachine()).toMachine).toEqual([]);
    });

    itKnownWrong(
      'teaches no lag',
      'what drips after it counts as if the app had stopped the shot',
      async () => {
        const { machine } = await endedByTheMachine();
        expect(machine).toEqual({ stopAtWeightP1: 36 });
      },
    );

    itKnownWrong(
      'is not stored as one that the weight stopped',
      'its last drops reach the weight, which is enough',
      async () => {
        const [{ brew }] = (await endedByTheMachine()).shots;
        expect(brew.stopped_by_weight).toBeFalse();
      },
    );
  });

  describe('on a phone that has trouble storing it', () => {
    it('is said to be lost when there is no room for it', async () => {
      const { driver, pull } = await open({
        unseen: [
          jasmine.stringContaining('write failed'),
          jasmine.stringContaining('BARISTAMODE_BREWS - 1 entries'),
        ],
      });
      driver.failStoring('shots');
      await pull(1, fastShot);
      await driver.waitForMessage('STORAGE_SAVE_FAILED');
      expect(driver.result().shots).toEqual([]);
    });

    it('is stored without its graph when there is no room for that, and the app says so', async () => {
      const { driver, pull } = await open({
        unseen: [jasmine.stringContaining('flow profile of the shot')],
      });
      driver.failStoring('graphs');
      await pull(1, fastShot);
      const { shots, messages } = driver.result();
      expect(shots.map(({ brew }) => brew)).toEqual([
        jasmine.objectContaining({
          brew_beverage_quantity: 35.7,
          flow_profile: '',
        }),
      ]);
      expect(messages).toContain('BARISTAMODE_SHOT_GRAPH_NOT_SAVED');
    });

    it('is stored whole when that takes longer than until everything is set back for the next one', async () => {
      const { driver, pull } = await open();
      driver.storeSlowly(1500);
      await pull(1, fastShot);
      await driver.wait(5000);
      expect(
        driver
          .result()
          .shots.map(({ brew, flow }) => [
            brew.brew_time,
            brew.brew_beverage_quantity,
            flow?.weight.length,
          ]),
      ).toEqual([[10, 35.7, 108]]);
    });
  });

  describe('that follows another one', () => {
    it('finds the scale set back and the graph empty a second later', async () => {
      const { driver, machine, scale } = await open();
      machine.pressProgram(1);
      await driver.play(fastShot);
      expect(driver.result().toScale).toEqual([...SET_BACK, 'START', 'STOP']);
      await driver.wait(1250);

      const { toScale, flow, brew } = driver.result();
      expect(toScale).toEqual([...SET_BACK, 'START', 'STOP', ...SET_BACK]);
      expect(inNumbers(flow)).toEqual({});
      expect(brew.brew_time).toBe(0);

      scale.put({ brew: 0 });
      machine.pressProgram(1);
      await driver.play(fastShot);
      expect(
        driver
          .result()
          .shots.map((shot) => [
            shot.brew.brew_time,
            shot.brew.brew_beverage_quantity,
            shot.flow.weight.length,
          ]),
      ).toEqual([
        [10, 35.7, 108],
        [10, 35.7, 108],
      ]);
      expect(driver.result().toMachine.length).toBe(2);
    });

    it('is stopped at its weight also when it starts within that second', async () => {
      const { driver, machine, scale } = await open();
      machine.pressProgram(1);
      await driver.play(fastShot);
      await driver.wait(300);
      scale.put({ brew: 0 });
      machine.pressProgram(1);
      await driver.play(fastShot);
      const { toMachine, toScale } = driver.result();
      expect(toMachine.map(([, command]) => command)).toEqual([
        STOP_P1,
        STOP_P1,
      ]);
      expect(toScale.slice(SET_BACK.length))
        .withContext('is not set back once the next one runs')
        .toEqual(['START', 'STOP', ...SET_BACK, 'START', 'STOP']);
    });

    it('is not the same one once more, which the machine takes a moment to stop', async () => {
      const { driver, pull } = await open({ settings: SETTING_OFF });
      await pull(1, fastShot);
      expect(driver.result().shots.length).toBe(1);
    });

    it('is not the one that the button of the scale has stopped, which the machine still shows for a moment', async () => {
      const { driver, machine, scale } = await open({
        settings: { ...ENDS_WHEN_DRY, bluetooth_command_delay: 0 },
      });
      machine.pressProgram(1);
      await driver.play(fastShot, { to: 7050 });
      scale.pressButton(SCALE_TIMER_COMMAND.STOP);
      await driver.wait(6000);
      const { shots, toMachine, messages } = driver.result();
      expect(shots.map(({ brew }) => brew.brew_beverage_quantity)).toEqual([
        26.5,
      ]);
      expect(toMachine).toEqual([[7050, STOP_P1]]);
      expect(messages).toEqual([SHOT_STARTED]);

      scale.put({ brew: 0 });
      machine.pressProgram(2);
      await driver.play(fastShot, { to: 3000 });
      expect(driver.result().messages).toEqual([SHOT_STARTED, SHOT_STARTED]);
    });

    it('is not the same one once more either with a scale that is set back at once', async () => {
      const { driver, pull } = await open({
        settings: { ...SETTING_OFF, bluetooth_command_delay: 0 },
      });
      await pull(1, fastShot);
      await driver.wait(3000);
      expect(driver.result().shots.length).toBe(1);
    });
  });
});
