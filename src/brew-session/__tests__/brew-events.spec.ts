import { BrewFlow } from '../../classes/brew/brewFlow';
import { SCALE_TIMER_COMMAND } from '../../classes/devices/bluetoothDevice';
import { ScaleType } from '../../classes/devices/types';
import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import type { BrewEvent, Shot } from '../brew-session';
import { BrewSessionDriver, ENDS_WHEN_DRY } from './brew-session-driver';
import { aMeticulous, SanremoStub, START_P1, STOP_P1 } from './machine-stubs';
import { RecordedPressure, RecordedScale } from './recorded-devices';
import filter from './recordings/filter.json';
import stopAtWeight from './recordings/stop-at-weight.json';
import { twoScales } from './two-scales';
import { useBrewSession } from './use-brew-session';

const STARTS_BY_WEIGHT = {
  ...ENDS_WHEN_DRY,
  bluetooth_scale_listening_threshold_active: true,
};

/**
 * What a brew tells whoever listens, and in which order. What it is told in the middle of a pass
 * is in brew-progress.spec.
 */
describe('What a brew tells', () => {
  let driver: BrewSessionDriver;
  const {
    test,
    awaitShot,
    commands,
    expectUnseen,
    openBaristaMode,
    openEspresso,
    openPourOver,
    startEspresso,
  } = useBrewSession((own) => (driver = own));

  /** Without what is said meanwhile. */
  const told = (): BrewEvent[] =>
    driver.events().filter(({ kind }) => kind !== 'notice');
  const kinds = () => told().map(({ kind }) => kind);
  /** That of the last stop. */
  const shot = (): Shot => {
    const [stopped] = driver
      .events()
      .filter((event) => event.kind === 'stopped')
      .slice(-1);
    return stopped?.shot;
  };

  test('is its start, its first drip and its stop, with a shot that has all of it', async () => {
    const pressure = new RecordedPressure();
    await startEspresso({ pressure, settings: {} });
    const began = Date.now();
    await driver.play(stopAtWeight, { to: 30_000 });
    const { averageFlow } = driver.reading();
    await driver.press('finish');

    const { brew, flow, stoppedBy } = driver.result();
    expect(told()).toEqual([
      { kind: 'started', by: 'button' },
      {
        kind: 'marked',
        mark: 'firstDrip',
        at: { seconds: brew.coffee_first_drip_time, milliseconds: 0 },
        by: 'scale',
      },
      { kind: 'stopped', shot: shot() },
    ]);
    expect(driver.state()).toEqual({ phase: 'done', shot: shot() });
    expect(shot()).toEqual({
      measured: {
        beverage: brew.brew_beverage_quantity,
        firstDrip: { seconds: brew.coffee_first_drip_time, milliseconds: 0 },
        time: jasmine.objectContaining({ seconds: 30 }),
      },
      flow: jasmine.any(BrewFlow),
      averageFlow: jasmine.any(Number),
      stoppedBy,
      beganAt: began,
      endedAt: began + 30_000,
      suppliers: jasmine.objectContaining({ weight: 'scale' }),
      program: undefined,
      target: undefined,
      machineNotes: [],
    });
    expect({ ...shot().flow }).toEqual({ ...flow });
    expect(shot().averageFlow).toBeCloseTo(averageFlow, 2);
  });

  test('is its stop at a weight, with a shot that has that very weight', async () => {
    await startEspresso({
      machine: new SanremoStub({ stopAtWeight: 36 }),
      settings: {},
    });
    await driver.play(stopAtWeight);

    const { brew, flow } = driver.result();
    const { actual_weight } = flow.weight.at(-1);
    expect(shot()).toEqual(
      jasmine.objectContaining({
        stoppedBy: 'weightReached',
        target: { grams: 36, by: 'machine' },
        measured: jasmine.objectContaining({ beverage: actual_weight }),
      }),
    );
    expect(shot().flow.weight.at(-1).actual_weight).toBe(actual_weight);
    expect(brew.brew_beverage_quantity).toBe(actual_weight);
  });

  test('is its start before a device hears of that', async () => {
    const scale = new RecordedScale();
    const heard: (readonly [string, string[]])[] = [];
    await openEspresso({ scale });
    spyOn(scale, 'setTimer').and.callFake((command) => {
      heard.push([command, kinds()]);
      return Promise.resolve();
    });
    await driver.press('start');

    expect(heard).toEqual([[SCALE_TIMER_COMMAND.START, ['started']]]);
  });

  test('is that it goes on, and that it is thrown away with the shot that it was', async () => {
    await startEspresso({ settings: {} });
    await driver.play(stopAtWeight, { to: 10_000 });
    await driver.press('finish');
    await driver.press('resume');
    expect(driver.state()).toEqual({
      phase: 'running',
      startedBy: 'button',
      weightIgnored: false,
    });
    await driver.play(stopAtWeight, { from: 10_000, to: 20_000 });
    await driver.press('finish');
    await driver.press('reset');

    expect(kinds()).toEqual([
      'started',
      'marked',
      'stopped',
      'resumed',
      'stopped',
      'reset',
    ]);
    expect(told().at(-1)).toEqual({ kind: 'reset', shot: shot() });
    expect(shot().flow.weight.length).toBeGreaterThan(0);
    expect(driver.state()).toEqual({ phase: 'before' });
  });

  describe('of a wait', () => {
    test('for the first weight, is what has begun it', async () => {
      const scale = new RecordedScale();
      await openEspresso({ scale, settings: STARTS_BY_WEIGHT });
      await driver.press('waitForScale');
      expect(driver.state()).toEqual({ phase: 'waiting', for: 'scale' });

      scale.put({ brew: 4 });
      await driver.wait(500);

      expect(told().slice(-2)).toEqual([
        { kind: 'waiting', for: 'scale' },
        { kind: 'started', by: 'scaleWeight', waitedFor: 'scale' },
      ]);
    });

    test('for the first weight, is nothing more once nobody waits', async () => {
      await openEspresso({ settings: STARTS_BY_WEIGHT });
      await driver.press('waitForScale');
      const before = kinds();

      await driver.press('stopWaiting');

      expect(driver.state()).toEqual({ phase: 'before' });
      expect(kinds()).toEqual(before);
    });

    test('for the first weight, does not end with one that was given up before', async () => {
      // The app gives this one time after its tare, in which the wait can be tapped away and begun anew.
      const scale = new RecordedScale('scale', { type: ScaleType.VARIA_AKU });
      await openEspresso({ scale, settings: STARTS_BY_WEIGHT });
      await driver.tap('waitForScale');
      await driver.wait(500);
      await driver.tap('stopWaiting');
      await driver.tap('waitForScale');
      await driver.wait(2000);
      expect(driver.state()).toEqual({ phase: 'waiting', for: 'scale' });

      scale.put({ brew: 4 });
      await driver.wait(500);

      expect(told().at(-1)).toEqual({
        kind: 'started',
        by: 'scaleWeight',
        waitedFor: 'scale',
      });
    });

    test('for the machine, is its report', async () => {
      const machine = new SanremoStub({ mode: SanremoYOUMode.LISTENING });
      await awaitShot({ machine });
      expect(driver.state()).toEqual({ phase: 'waiting', for: 'machine' });

      machine.pressProgram(1);
      await driver.wait(500);

      expect(told()).toEqual([
        { kind: 'waiting', for: 'machine' },
        { kind: 'started', by: 'machine', waitedFor: 'machine' },
      ]);
    });

    test('for the machine, is who has asked for it where that cannot be reached', async () => {
      expectUnseen([jasmine.stringContaining('could not connect')]);
      const machine = new SanremoStub({ mode: SanremoYOUMode.LISTENING });
      await openEspresso({ machine });
      machine.dropSocket();
      await driver.press('waitForMachine');
      await driver.wait(3000);

      expect(driver.events()).toEqual([
        { kind: 'waiting', for: 'machine' },
        { kind: 'started', by: 'button', waitedFor: 'machine' },
        {
          kind: 'notice',
          key: 'PREPARATION_DEVICE.TYPE_SANREMO_YOU.WE_COULD_NOT_CONNECT',
          tone: 'dialog',
        },
      ]);
    });

    test('is no shot when it is thrown away', async () => {
      const machine = new SanremoStub({ mode: SanremoYOUMode.LISTENING });
      await awaitShot({ machine });
      await driver.press('stopWaiting');

      expect(told()).toEqual([
        { kind: 'waiting', for: 'machine' },
        { kind: 'reset' },
      ]);
    });
  });

  test('is that it counts from 0 again once its machine shows the shot', async () => {
    await startEspresso({ machine: new SanremoStub(), scale: undefined });
    await driver.wait(3000);

    expect(kinds()).toEqual(['started', 'countsAnew']);
  });

  test('is each shot of the barista mode with its program, and where it was to stop', async () => {
    const machine = new SanremoStub({ stored: { stopAtWeightP1: 36 } });
    await openBaristaMode({ machine });
    machine.pressProgram(1);
    await driver.play(stopAtWeight, { to: 20_000 });
    expect(driver.state()).toEqual({
      phase: 'running',
      startedBy: 'machine',
      weightIgnored: false,
      program: 'P1',
    });

    await driver.play(stopAtWeight, { from: 20_000 });
    await driver.wait(3000);

    expect(told()).toEqual([
      { kind: 'started', by: 'machine' },
      { kind: 'stopped', shot: shot() },
      { kind: 'reset', shot: shot() },
    ]);
    expect(shot()).toEqual(
      jasmine.objectContaining({
        stoppedBy: 'weightReached',
        program: 'P1',
        target: { grams: 36, by: 'machine' },
        measured: jasmine.objectContaining({ beverage: 35.9 }),
      }),
    );
  });

  it('is what somebody does at the scale', async () => {
    const scale = new RecordedScale();
    await openPourOver({ scale });
    await driver.press('start');
    await driver.play(filter, { to: 10_000 });

    scale.tareByHand();
    scale.tareEvent.emit();
    driver.answerQuestions('no');
    scale.pressButton(SCALE_TIMER_COMMAND.RESET);
    await driver.wait(500);

    expect(told().slice(-2)).toEqual([
      { kind: 'tared', by: 'scale' },
      { kind: 'resetAtScale' },
    ]);
    expect(driver.state().phase).toBe('running');
  });

  it('is a tare by the app and a mark that somebody has set, with the time of it', async () => {
    await openPourOver();
    await driver.press('tare');
    await driver.press('start');
    await driver.wait(7000);
    await driver.press('bloom');

    expect(told()).toEqual([
      { kind: 'tared', by: 'app' },
      { kind: 'started', by: 'button' },
      {
        kind: 'marked',
        mark: 'bloom',
        at: jasmine.objectContaining({ seconds: 7 }),
        by: 'user',
      },
    ]);
  });

  it('is that it does not start from a time that has to be reset before', async () => {
    await openEspresso({});
    await driver.enterTime('time', 25);
    await driver.press('start');

    expect(told()).toEqual([{ kind: 'startRefused', why: 'lockedByDevice' }]);
    expect(driver.state()).toEqual({ phase: 'before' });
  });

  it('is in its state that the weight is ignored', async () => {
    await startEspresso({
      settings: { bluetooth_scale_ignore_weight_button_active: true },
    });
    await driver.press('ignore');
    expect(driver.state()).toEqual(
      jasmine.objectContaining({ phase: 'running', weightIgnored: true }),
    );

    await driver.press('ignore');
    expect(driver.state()).toEqual(
      jasmine.objectContaining({ phase: 'running', weightIgnored: false }),
    );
  });

  test('is that a device says nothing', async () => {
    const scale = new RecordedScale();
    scale.silent = true;
    await openPourOver({ scale });
    await driver.wait(5000);

    expect(told()).toEqual([
      {
        kind: 'silent',
        device: 'scale',
        name: jasmine.any(String),
        hint: 'DEVICE_SILENCE_HINT.SCALE',
      },
    ]);
  });

  describe('may be answered at once', () => {
    test('with a reset in the middle of it, whose shot has the weight of that very moment', async () => {
      // A machine that weighs tells ten weights a second, of which a view gets one.
      await openEspresso({
        machine: aMeticulous(),
        scale: undefined,
        settings: { bluetooth_scale_first_drip_threshold: 1.5 },
      });
      driver.askAt('marked', 'reset');
      await driver.press('start');
      await driver.wait(12_000);

      const reset = told().find(({ kind }) => kind === 'reset');
      const { measured, flow, stoppedBy } = (reset as { shot: Shot }).shot;
      expect(stoppedBy).toBe('button');
      expect(measured.beverage).toBeGreaterThanOrEqual(1.5);
      expect(measured.beverage).toBeCloseTo(
        flow.weight.at(-1).actual_weight,
        1,
      );
    });

    test('with a reset, which comes only once the machine has its start, and stops it again', async () => {
      const machine = new SanremoStub();
      await openEspresso({ machine, scale: undefined });
      driver.askAt('started', 'reset');
      await driver.press('start');
      await driver.wait(3000);

      expect(commands()).toEqual([START_P1, STOP_P1]);
      expect(machine.brews).toBeFalse();
      expect(kinds()).toEqual(['started', 'reset']);
      expect(driver.state()).toEqual({ phase: 'before' });
      expect(driver.result().brew.brew_time).toBe(0);
    });

    it('with a reset, after which the form has no brew either: its start was felt, and the scale follows the method', async () => {
      await openEspresso({
        scale: new RecordedScale('espresso'),
        otherMethod: { style: PREPARATION_STYLE_TYPE.POUR_OVER },
        settings: {
          ...twoScales({ espresso: 'espresso', filter: 'filter' }),
          haptic_feedback_active: true,
          haptic_feedback_brew_started: true,
        },
      });
      driver.askAt('started', 'reset');
      await driver.press('start');
      await driver.wait(1000);
      await driver.changeMethod();

      expect(driver.result().vibrations).toBe(1);
      expect(driver.result().scalesLookedFor).toContain('filter');
    });
  });
});
