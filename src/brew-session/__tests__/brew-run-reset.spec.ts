import { SCALE_TIMER_COMMAND } from '../../classes/devices/bluetoothDevice';
import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import type { ISettings } from '../../interfaces/settings/iSettings';
import { advance, useFakeClock } from '../../test-utils/fake-clock';
import { BARISTA_SERIES, BREW_FORM, type BrewMode } from '../brew-modes';
import type { BrewEvent, Shot } from '../brew-session';
import type { FormerForm } from '../former-form';
import type { MachineListener } from '../machines/brew-machine';
import { SanremoBrewMachine } from '../machines/sanremo';
import { DELAY } from './linked-scale';
import { RecordedScale, SET_BACK } from './recorded-devices';
import { SessionByHand } from './session-by-hand';

/** A series waits so long after the stop of a shot. */
const NEXT_SHOT_MS = 1000;

/**
 * What a reset throws away, and what happens until the next brew can begin. What the devices are
 * told is in the specs of whole brews.
 */
describe('A brew session that throws its brew away', () => {
  let hand: SessionByHand;
  let scale: RecordedScale;
  /** The machine reports with it, once the brew listens. */
  let machine: MachineListener | undefined;
  let stopOfMachine: jasmine.Spy<SanremoBrewMachine['stop']>;
  let told: BrewEvent[];
  /** What happens, in turn. */
  let happened: string[];

  useFakeClock();

  beforeEach(() => {
    machine = undefined;
    const part = SanremoBrewMachine.prototype;
    spyOn(part, 'listen').and.callFake((listener) => {
      machine = listener;
      return () => (machine = undefined);
    });
    stopOfMachine = spyOn(part, 'stop').and.resolveTo('confirmed');
    open();
  });

  afterEach(() => hand.run.dispose());

  function open(
    mode: BrewMode = BREW_FORM,
    settings: Partial<ISettings> = {},
  ): void {
    hand?.run.dispose();
    [told, happened] = [[], []];
    hand = new SessionByHand({
      mode,
      settings: { bluetooth_command_delay: DELAY, ...settings },
      clockSetBySession: () => happened.push('the form takes the time'),
      cover: async (work) => {
        happened.push('covered');
        await work();
        happened.push('uncovered');
      },
    });
    scale = new RecordedScale();
    hand.connect(scale);
    hand.run.follow({
      isSetBack: () => {
        happened.push('the form is ready');
        return Promise.resolve();
      },
    } as FormerForm);
    hand.run.events$.subscribe((event) => {
      told.push(event);
      happened.push(event.kind);
    });
  }

  /** One that is there and shows no shot. */
  function connectSanremo(): void {
    hand.connectMachine({
      type: PreparationDeviceType.SANREMO_YOU,
      connected: true,
      driver: {
        hasStatus: () => true,
        getShotReference: () => ({ kind: 'unknown' }),
        getActualShotData: () => ({ statusPhase: 0 }),
        sendYoumodFinalWeight: () => undefined,
      },
    });
  }

  /** For that long, with `grams` of coffee just before its end. */
  async function run(ms: number, grams = 20): Promise<void> {
    hand.run.progress.begins('button');
    hand.run.parts.brewSources.hold();
    hand.run.parts.holdScale();
    hand.run.parts.readingPath.hold();
    hand.run.parts.readingPath.recordScale();
    hand.run.clock.start();
    scale.put({ brew: grams });
    await advance(ms - 100);
    scale.report();
    await advance(100);
  }

  const brew = async (ms: number) => {
    await run(ms);
    hand.run.stop('button');
  };

  const setBack = async () => {
    const isReady = hand.run.reset();
    await advance(SET_BACK.length * DELAY);
    await isReady;
  };
  /** The one that came with the last event of its kind. */
  const shotOf = (kind: 'reset' | 'stopped'): Shot =>
    told.filter((event) => event.kind === kind).at(-1)['shot' as never];

  it('is before a brew at once, and a view gets the shot that is gone', async () => {
    await brew(3000);
    hand.run.resume('button');
    hand.run.stop('button');
    const shot = shotOf('stopped');
    expect(hand.run.parts.recorder.flow.pauses.length).toBe(1);
    let seconds: number;
    hand.run.readings.changes$.subscribe(
      (reading) => (seconds = reading.seconds),
    );

    void hand.run.reset();

    expect(shotOf('reset')).toBe(shot);
    expect(hand.run.state()).toEqual({ phase: 'before' });
    expect(hand.run.clock.now()).toEqual({ seconds: 0, milliseconds: 0 });
    expect(seconds).toBe(0);
    expect(hand.run.measured()).toEqual({});
    expect(hand.run.hasData()).toBeFalse();
    expect(hand.run.parts.recorder.flow.pauses).toBeUndefined();
    expect(hand.chart.pauses).toEqual([]);
    expect(hand.run.parts.brewEnd.stoppedBy()).toBeNull();
  });

  it('has its exact time and its last grams, too, where it still ran', async () => {
    open(BREW_FORM, { brew_milliseconds: true });
    await run(3004);

    void hand.run.reset();

    const { measured, stoppedBy } = shotOf('reset');
    expect(measured).toEqual({
      time: { seconds: 3, milliseconds: 4 },
      beverage: 20,
      firstDrip: { seconds: 2, milliseconds: 900 },
    });
    expect(stoppedBy).toBe('button');
    expect(hand.run.clock.now()).toEqual({ seconds: 0, milliseconds: 0 });
    await advance(2000);
    expect(hand.run.clock.now().seconds).toBe(0);
  });

  it('has what a machine has weighed in its last second, which a view was not told yet', async () => {
    const { measuredValues } = hand.run.parts;
    hand.run.progress.begins('button');
    hand.run.clock.start();
    await advance(3000);
    measuredValues.weighed('beverage', 1.6);
    measuredValues.weighed('beverage', 2.4);
    expect(hand.run.measured().beverage).toBe(1.6);

    void hand.run.reset();

    expect(shotOf('reset').measured.beverage).toBe(2.4);
  });

  it('covers the app until its devices and the form are ready for the next brew', async () => {
    await brew(3000);
    happened = [];
    const { length } = scale.commands;

    await setBack();

    expect(happened).toEqual([
      'the form takes the time',
      'reset',
      'covered',
      'the form is ready',
      'uncovered',
    ]);
    expect(scale.commands.slice(length)).toEqual(SET_BACK);
    // It was tared with the coffee on it.
    scale.put({ brew: 32 });
    scale.report();
    expect(hand.run.readings.latest().onScale).toBe(12);
  });

  it('has nothing to wait for where nothing is connected and nothing was recorded', async () => {
    hand.connect(null);

    await hand.run.reset();

    expect(happened).toEqual(['the form takes the time', 'reset']);
  });

  it('leaves a brew that has begun meanwhile what it has', async () => {
    await brew(3000);
    happened = [];
    const isReady = hand.run.reset();
    hand.run.progress.begins('button');
    hand.run.parts.scaleLink.holdForRecording();
    hand.run.parts.readingPath.hold();
    hand.run.parts.readingPath.recordScale();

    await advance(SET_BACK.length * DELAY);
    await isReady;

    expect(happened).not.toContain('the form is ready');
    expect(scale.commands.slice(-1)).toEqual(['TARE']);
    scale.put({ brew: 3 });
    scale.report();
    expect(hand.run.parts.recorder.flow.weight.length).toBe(1);
  });

  it('sets its scale back to the end where such a brew is gone by then as well, or its clock would count on', async () => {
    await brew(3000);
    const { length } = scale.commands;
    const isReady = hand.run.reset();
    hand.run.progress.begins('button');
    hand.run.parts.scaleLink.holdForRecording();
    hand.run.clock.start();
    hand.run.stop('button');
    expect(hand.run.load(undefined)).toBeTrue();

    await advance(SET_BACK.length * DELAY);
    await isReady;

    const [tare, ...clock] = SET_BACK;
    const stopOfTheBrew = SCALE_TIMER_COMMAND.STOP;
    expect(scale.commands.slice(length)).toEqual([
      tare,
      stopOfTheBrew,
      ...clock,
    ]);
  });

  it('counts the weight of its scale again that was ignored', async () => {
    hand.run.ignoreWeight(true);
    await brew(3000);
    void hand.run.reset();

    hand.run.progress.begins('button');

    expect(hand.run.state()).toEqual({
      phase: 'running',
      startedBy: 'button',
      weightIgnored: false,
    });
  });

  it('counts a cup once again that was one of two', async () => {
    hand.choose({ oneOfTwoCups: true });
    await run(3000);
    expect(hand.run.readings.latest().onScale).toBe(40);

    void hand.run.reset();

    // It was tared with the coffee on it.
    scale.put({ brew: 30 });
    scale.report();
    expect(hand.run.readings.latest().onScale).toBe(10);
  });

  describe('gives the shot back that was thrown away', () => {
    /** Five seconds later. */
    const bringBack = async () => {
      void hand.run.reset();
      await advance(5000);
      hand.run.load(shotOf('reset'));
      expect(hand.run.state()).toEqual({
        phase: 'done',
        shot: shotOf('stopped'),
      });
    };

    it('to go on from it with its pause', async () => {
      hand.connect(null);
      await brew(12_000);
      await bringBack();

      hand.run.resume('button');
      await advance(3000);
      hand.run.stop('button');

      expect(hand.run.clock.now().seconds).toBe(15);
      expect(shotOf('stopped').flow.pauses).toEqual([
        { start: 11.999, duration: 5 },
      ]);
    });

    it('but not to go on where its scale has weighed it, which was tared by the reset', async () => {
      await brew(12_000);
      const began = hand.run.clock.beganAt();
      await bringBack();

      expect(hand.run.clock.status()).toEqual(
        jasmine.objectContaining({ started: false, hasTime: true }),
      );
      expect(hand.run.clock.beganAt()).toBe(began);
      hand.run.resume('button');
      await advance(3000);
      expect(hand.run.clock.now().seconds).toBe(12);
      expect(hand.run.state().phase).toBe('done');
    });
  });

  it('leaves its machine, whose shot nobody waits for any more', () => {
    connectSanremo();
    hand.run.progress.begins('button');
    hand.run.parts.machineLink.begin();
    machine.awaitsShot('the text of a shot that starts soon');
    expect(hand.run.busy()?.key).toBe('the text of a shot that starts soon');

    void hand.run.reset();

    expect(machine).toBeUndefined();
    expect(hand.run.busy()).toBeNull();
  });

  it('stops its machine as "Done" does, or that would brew on with nobody to stop it at its weight', async () => {
    connectSanremo();
    await run(3000);

    void hand.run.reset();

    expect(stopOfMachine.calls.allArgs()).toEqual([['brewOver']]);
    expect(told.map(({ kind }) => kind)).not.toContain('stopped');
  });

  it('tells its machine nothing more where the brew had stopped before', async () => {
    connectSanremo();
    await brew(3000);
    stopOfMachine.calls.reset();

    void hand.run.reset();

    expect(stopOfMachine).not.toHaveBeenCalled();
  });

  describe('for the next shot of a series', () => {
    beforeEach(() => {
      open(BARISTA_SERIES);
      connectSanremo();
      hand.moments$.next({ kind: 'ready' });
    });

    it('does so a second after the stop, and listens once the scale is set back', async () => {
      await brew(9000);
      expect(machine).toBeUndefined();
      await advance(NEXT_SHOT_MS - 1);
      expect(hand.run.state().phase).toBe('done');

      await advance(1);
      expect(hand.run.state().phase).toBe('before');
      expect(machine)
        .withContext('while the scale is still set back')
        .toBeUndefined();
      await advance(SET_BACK.length * DELAY);
      expect(machine).toBeDefined();
    });

    it('does so once: a reset by hand in that second leaves the next shot alone', async () => {
      await brew(9000);
      await advance(500);
      await setBack();
      await run(NEXT_SHOT_MS);

      expect(hand.run.state().phase).toBe('running');
      expect(hand.run.clock.now().seconds).toBe(1);
    });

    it('does not where the shot goes on', async () => {
      await brew(9000);
      await advance(500);
      hand.run.resume('button');
      await advance(NEXT_SHOT_MS);

      expect(hand.run.state().phase).toBe('running');
    });

    it('does nothing more once it was left', async () => {
      await brew(9000);
      hand.run.dispose();
      const { length } = scale.commands;

      await advance(NEXT_SHOT_MS + SET_BACK.length * DELAY);

      expect(hand.run.clock.now().seconds).toBe(9);
      expect(scale.commands.length).toBe(length);
      expect(machine).toBeUndefined();
    });
  });

  it('goes no further where it was left while the scale is still set back', async () => {
    await brew(3000);
    happened = [];
    const isReady = hand.run.reset();
    hand.run.dispose();
    await advance(SET_BACK.length * DELAY);
    await isReady;

    expect(happened).toEqual([
      'the form takes the time',
      'reset',
      'covered',
      'uncovered',
    ]);
    expect(scale.commands.slice(-1)).toEqual(['TARE']);
    expect(scale.commands).not.toContain(SCALE_TIMER_COMMAND.RESET);
  });
});
