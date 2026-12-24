import { TestBed } from '@angular/core/testing';

import { STORED_BREW } from '../../brew-session/brew-modes';
import type {
  BrewAction,
  BrewEvent,
  BrewPlan,
  BrewReading,
  BrewState,
  Shot,
} from '../../brew-session/brew-session';
import { BrewSessions } from '../../brew-session/brew-sessions.service';
import { BrewFlow } from '../../classes/brew/brewFlow';
import { advance, useFakeClock } from '../fake-clock';
import { provideStandIn } from '../provide-stand-in';
import { sourcesWith } from '../sources-with';
import { shotOf, StandInSession } from '../stand-in-session';

const SCALE = sourcesWith({ scale: true });

describe('StandInSession', () => {
  useFakeClock();

  let session: StandInSession;
  /** What it has told, each with the phase it was in by then. */
  let told: string[];

  beforeEach(() => {
    session = new StandInSession();
    told = [];
    session.events$.subscribe(({ kind }) =>
      told.push(`${kind} in ${session.state().phase}`),
    );
  });

  afterEach(() => session.dispose());

  const offered = () => [...session.offers()].sort();

  it('stands in for the session that a screen opens', () => {
    TestBed.configureTestingModule({ providers: [provideStandIn(session)] });
    const options = { mode: STORED_BREW, plan: () => ({}) as BrewPlan };

    expect(TestBed.inject(BrewSessions).open(options)).toBe(session);
    expect(session.options).toBe(options);
  });

  it('notes what is pressed and does nothing of it', () => {
    session.press('start');
    session.press('tare');

    expect(session.pressed).toEqual(['start', 'tare']);
    expect(session.state().phase).toBe('before');
    expect(told).toEqual([]);
  });

  describe('can stand where a brew can', () => {
    const states: Record<string, [BrewState, readonly BrewAction[]]> = {
      'before the start': [{ phase: 'before' }, ['reset', 'start', 'tare']],
      'waiting for the scale': [
        { phase: 'waiting', for: 'scale' },
        ['reset', 'startNow', 'stopWaiting', 'tare'],
      ],
      'waiting for the machine': [
        { phase: 'waiting', for: 'machine' },
        ['reset', 'startNow', 'stopWaiting', 'tare'],
      ],
      starting: [{ phase: 'starting' }, ['reset', 'stopWaiting']],
      running: [
        { phase: 'running', startedBy: 'button', weightIgnored: false },
        ['finish', 'ignoreWeight', 'reset', 'tare'],
      ],
      'running with an ignored weight': [
        { phase: 'running', startedBy: 'button', weightIgnored: true },
        ['countWeight', 'finish', 'reset', 'tare'],
      ],
      'done, and it can go on': [
        { phase: 'done', shot: shotOf() },
        ['reset', 'resume', 'tare'],
      ],
      'done, as it was stored': [
        { phase: 'done', shot: shotOf({ stoppedBy: null }) },
        ['reset', 'start', 'tare'],
      ],
    };

    for (const [where, [state, offers]] of Object.entries(states)) {
      it(where, () => {
        session.sources.set(SCALE);
        session.state.set(state);

        expect(offered()).toEqual([...offers]);
      });
    }

    it('without a scale in reach, so there is nothing to tare', () => {
      expect(offered()).toEqual(['reset', 'start']);

      session.sources.set({ ...SCALE, away: ['scale'] });

      expect(offered()).toEqual(['reset', 'start']);
    });

    it('with a pressure sensor, which can be set to zero', () => {
      session.sources.set(sourcesWith({ pressureSensor: true }));

      expect(offered()).toEqual(['reset', 'start', 'zeroPressure']);
    });
  });

  it('offers what a test says until the brew stands elsewhere', () => {
    const every: Record<BrewAction, true> = {
      start: true,
      waitForMachine: true,
      waitForScale: true,
      startNow: true,
      stopWaiting: true,
      finish: true,
      resume: true,
      reset: true,
      tare: true,
      ignoreWeight: true,
      countWeight: true,
      bloom: true,
      firstDrip: true,
      zeroPressure: true,
    };
    const actions = Object.keys(every) as BrewAction[];

    session.offers.set(new Set(actions));
    expect(offered()).toEqual([...actions].sort());
    session.start();

    expect(offered()).toEqual(['finish', 'reset']);
  });

  it('tells every event that a test gives it', () => {
    const shot = shotOf();
    const events: Record<BrewEvent['kind'], BrewEvent> = {
      waiting: { kind: 'waiting', for: 'scale' },
      started: { kind: 'started', by: 'button' },
      countsAnew: { kind: 'countsAnew' },
      stopped: { kind: 'stopped', shot },
      resumed: { kind: 'resumed' },
      reset: { kind: 'reset', shot },
      marked: {
        kind: 'marked',
        mark: 'bloom',
        at: { seconds: 5, milliseconds: 0 },
        by: 'user',
      },
      tared: { kind: 'tared', by: 'scale' },
      resetAtScale: { kind: 'resetAtScale' },
      startRefused: { kind: 'startRefused', why: 'lockedByDevice' },
      silent: { kind: 'silent', device: 'scale', name: 'Scale', hint: 'HINT' },
      notice: { kind: 'notice', key: 'NOTICE', tone: 'toast' },
    };

    Object.values(events).forEach((event) => session.tell(event));

    expect(told).toEqual(
      Object.keys(events).map((kind) => `${kind} in before`),
    );
  });

  describe('runs a brew as a test says', () => {
    it('from the start to its end, with the time of its clock', async () => {
      session.start('scaleWeight');
      await advance(24_000);
      expect(session.clock.seconds()).toBe(24);

      session.stop({ measured: { beverage: 36.4 } });

      const time = { seconds: 24, milliseconds: 0 };
      expect(session.measured()).toEqual({ beverage: 36.4, time });
      expect(session.shotSoFar()).toEqual(
        shotOf({ measured: { beverage: 36.4, time } }),
      );
      expect(told).toEqual(['started in running', 'stopped in done']);
    });

    it('after a wait, of which its clock keeps nothing', async () => {
      const waits: unknown[] = [];
      session.events$.subscribe((event) => {
        if (event.kind === 'started') {
          waits.push(event.waitedFor);
        }
      });
      session.wait('machine');
      await advance(3000);
      expect(session.clock.seconds()).toBe(3);

      session.start('machine');

      expect(session.clock.seconds()).toBe(0);
      expect(waits).toEqual(['machine']);
      expect(told).toEqual(['waiting in waiting', 'started in running']);
    });

    it('and lets its clock stand while the first weight is waited for', async () => {
      session.wait('scale');
      await advance(3000);

      expect(session.clock.seconds()).toBe(0);
      expect(told).toEqual(['waiting in waiting']);
    });

    it('on after its end, from the time it had', async () => {
      session.start('pressure');
      await advance(10_000);
      session.stop({ measured: { beverage: 20 } });

      session.resume();
      await advance(5000);

      expect(session.state()).toEqual({
        phase: 'running',
        startedBy: 'pressure',
        weightIgnored: false,
      });
      expect(session.clock.seconds()).toBe(15);
      expect(session.measured()).toEqual({ beverage: 20 });
      expect(told.at(-1)).toBe('resumed in running');
    });

    it('with its bloom and its first drip', async () => {
      session.start();
      await advance(7000);

      session.mark('firstDrip', 'scale');

      expect(session.measured()).toEqual({
        firstDrip: { seconds: 7, milliseconds: 0 },
      });
      expect(told.at(-1)).toBe('marked in running');
    });
  });

  describe('gives readings', () => {
    let changes: BrewReading[];

    beforeEach(() => {
      changes = [];
      session.readings.changes$.subscribe((reading) => changes.push(reading));
    });

    /** What the brew has of the weight in the last reading. */
    const counted = () => session.readings.latest().counted;

    it('to whoever looks now and to whoever listens', async () => {
      session.start();
      await advance(2000);

      session.send({ weight: 3.4, flow: 1.7 });

      const reading = { seconds: 2, weight: 3.4, counted: 3.4, flow: 1.7 };
      expect(session.readings.latest()).toEqual(reading);
      expect(changes).toEqual([reading]);
    });

    it('that count for no brew before its start, though a cup stands on the scale', () => {
      session.send({ weight: 212 });
      expect(counted()).toBeUndefined();

      session.wait('scale');
      session.send({ weight: 212 });

      expect(counted()).toBeUndefined();
    });

    it('of which the brew keeps the last weight it has taken while the scale is ignored', () => {
      session.start();
      session.send({ weight: 18 });

      session.ignoreWeight(true);
      session.send({ weight: 25 });
      expect(counted()).toBe(18);

      session.ignoreWeight(false);
      session.send({ weight: 26 });
      expect(counted()).toBe(26);
    });

    it('and one that it refuses, as that of a lifted cup', () => {
      session.start();
      session.send({ weight: 33.4 });

      session.send({ weight: -168.3, counted: 33.4 });
      session.stop();
      session.send({ weight: -168.3 });

      expect(counted()).toBe(33.4);
    });

    it('without anything counted while nobody weighs, but the brew keeps what it has', () => {
      session.start();
      session.send({ weight: 18 });
      session.ignoreWeight(true);

      session.send({ pressure: 9 });
      expect(session.readings.latest()).toEqual({ seconds: 0, pressure: 9 });

      session.send({ weight: 25 });
      expect(counted()).toBe(18);
    });

    it('of which the first of a brew that runs gives it a curve', () => {
      session.send({ weight: 212 });
      expect(session.hasData()).toBeFalse();

      session.start();
      session.send({});
      expect(session.hasData()).toBeFalse();
      session.send({ pressure: 0 });
      expect(session.hasData()).toBeTrue();

      session.reset();
      expect(session.hasData()).toBeFalse();
    });

    it('and forgets with a reset what the brew had taken', () => {
      session.start();
      session.send({ weight: 18 });

      session.reset();
      expect(session.readings.latest()).toEqual({ seconds: 0 });
      session.start();
      session.ignoreWeight(true);
      session.send({ weight: 20 });

      expect(counted()).toBeUndefined();
    });
  });

  describe('gives a shot away and takes it back', () => {
    it('with the reset, which is told with what was thrown away', async () => {
      const thrownAway: unknown[] = [];
      session.events$.subscribe((event) => {
        if (event.kind === 'reset') {
          thrownAway.push(event.shot);
        }
      });
      session.start();
      await advance(8000);
      session.stop({ measured: { water: 120 } });
      const shot = session.shotSoFar();

      session.reset();

      expect(thrownAway).toEqual([shot]);
      expect(session.state()).toEqual({ phase: 'before' });
      expect(session.measured()).toEqual({});
      expect(session.clock.seconds()).toBe(0);
      expect(session.shotSoFar()).toBeUndefined();

      expect(session.load(shot)).toBeTrue();

      expect(session.state()).toEqual({ phase: 'done', shot });
      expect(session.measured()).toEqual(shot.measured);
      expect(session.clock.seconds()).toBe(8);
    });

    it('of a brew that still runs as one that a tap has ended', () => {
      let shot: Shot | undefined;
      session.events$.subscribe((event) => {
        shot = event.kind === 'reset' ? event.shot : undefined;
      });
      session.start();
      expect(session.shotSoFar().stoppedBy).toBeNull();

      session.reset();

      expect(shot.stoppedBy).toBe('button');
    });

    it('with the wait for the first weight, which begins with a reset', () => {
      const thrownAway: unknown[] = [];
      session.events$.subscribe((event) => {
        if (event.kind === 'reset') {
          thrownAway.push(event.shot);
        }
      });
      session.load({ measured: { beverage: 36 } });
      const shot = session.shotSoFar();

      session.wait('scale');

      expect(thrownAway).toEqual([shot]);
      expect(told).toEqual(['reset in before', 'waiting in waiting']);
      expect(session.measured()).toEqual({});
    });

    it('but not with the wait for the machine, which is a start', () => {
      session.load({ measured: { beverage: 36 } });

      session.wait('machine');

      expect(told).toEqual(['waiting in waiting']);
      expect(session.measured()).toEqual({});
    });

    it('but has none after a wait', () => {
      session.wait('scale');

      session.reset();

      expect(told.at(-1)).toBe('reset in before');
      expect(session.shotSoFar()).toBeUndefined();
    });

    it('that cannot go on where its scale has weighed it, as that was set to zero since', () => {
      session.sources.set(SCALE);
      session.start();
      session.stop({ suppliers: SCALE });
      expect(session.offers()).toContain('resume');
      const shot = session.shotSoFar();
      session.reset();

      session.load(shot);
      expect(offered()).toEqual(['reset', 'tare']);

      session.enterTime({ seconds: 12, milliseconds: 0 });
      expect(offered()).toEqual(['reset', 'tare']);

      session.sources.set({ ...SCALE, away: ['scale'] });
      expect(offered()).toEqual(['reset']);
    });

    it('that goes on where no scale has weighed it, and ends as a brew of its own', () => {
      session.sources.set(SCALE);
      session.load(shotOf({ measured: { beverage: 20 } }));
      expect(session.offers()).toContain('resume');

      session.resume();
      session.stop({ suppliers: SCALE });

      expect(session.offers()).toContain('resume');
    });

    it('and does not take the next one for it', () => {
      const shot = shotOf({ suppliers: SCALE });
      session.load(shot);
      session.reset();

      session.state.set({ phase: 'done', shot });

      expect(session.offers()).toContain('resume');
    });

    it('for a stored brew, which can only begin anew', () => {
      const measured = { time: { seconds: 27, milliseconds: 0 }, beverage: 36 };

      expect(session.load({ measured })).toBeTrue();

      expect(session.shotSoFar()).toEqual(
        shotOf({ measured, stoppedBy: null }),
      );
      expect(offered()).toEqual(['reset', 'start']);
      expect(told).toEqual([]);
    });

    it('with its curve, where it has one', () => {
      const flow = new BrewFlow();
      session.load({ measured: {}, flow });
      expect(session.hasData()).toBeFalse();

      flow.pressureFlow.push({
        timestamp: '08:00:00.000',
        brew_time: '0.0',
        actual_pressure: 9,
        old_pressure: 9,
      });
      session.load({ measured: {}, flow });

      expect(session.hasData()).toBeTrue();
    });

    it('and shows none again when it is given none', () => {
      session.load({
        measured: { time: { seconds: 27, milliseconds: 0 }, beverage: 36 },
      });

      expect(session.load(undefined)).toBeTrue();

      expect(session.state()).toEqual({ phase: 'before' });
      expect(session.measured()).toEqual({});
      expect(session.clock.seconds()).toBe(0);
    });

    it('but not while a brew waits, starts or runs', () => {
      for (const state of [
        { phase: 'waiting', for: 'scale' },
        { phase: 'starting' },
        { phase: 'running', startedBy: 'button', weightIgnored: false },
      ] as const) {
        session.state.set(state);

        expect(session.load({ measured: {} })).toBeFalse();
        expect(session.state()).toEqual(state);
      }
    });
  });

  describe('takes a time that somebody types', () => {
    const time = { seconds: 240, milliseconds: 0 };

    it('before the start, from which it goes on', async () => {
      session.enterTime(time);
      expect(session.shotSoFar()).toEqual(
        shotOf({ measured: { time }, stoppedBy: null }),
      );

      session.start();
      await advance(1000);

      expect(session.clock.seconds()).toBe(241);
    });

    it('and that still counts once the start is under way', async () => {
      session.enterTime(time);
      session.state.set({ phase: 'starting' });

      session.start();
      await advance(1000);

      expect(session.clock.seconds()).toBe(241);
    });

    it('but not that of a stored brew, which begins anew', async () => {
      session.load({ measured: { time } });
      session.state.set({ phase: 'starting' });

      session.start();
      await advance(1000);

      expect(session.clock.seconds()).toBe(1);
    });

    it('after the shot, as a correction of it', () => {
      session.start();
      session.stop({ measured: { beverage: 36 } });

      session.enterTime(time);

      expect(session.measured()).toEqual({ beverage: 36, time });
      expect(session.shotSoFar().measured).toEqual({ beverage: 36, time });
      expect(session.clock.seconds()).toBe(240);
    });
  });

  describe('ends for a save', () => {
    it('a brew that runs, and gives its shot', () => {
      session.start();

      const shot = session.endForSaving();

      expect(session.state()).toEqual({ phase: 'done', shot });
      expect(shot.stoppedBy).toBe('saving');
      expect(told.at(-1)).toBe('stopped in done');
    });

    it('a wait and a start, of which nothing is left', () => {
      session.wait('scale');
      expect(session.endForSaving()).toBeUndefined();
      expect(session.state().phase).toBe('before');

      session.state.set({ phase: 'starting' });
      expect(session.endForSaving()).toBeUndefined();
      expect(session.state().phase).toBe('before');
    });

    it('a start that is taken back, but not the time that somebody has typed for it', () => {
      const time = { seconds: 240, milliseconds: 0 };
      session.enterTime(time);
      session.state.set({ phase: 'starting' });

      expect(session.endForSaving()).toEqual(
        shotOf({ measured: { time }, stoppedBy: null }),
      );
      expect(session.state().phase).toBe('before');
    });

    it('nothing where the brew is over, and gives its shot again', () => {
      session.start();
      session.stop();
      const shot = session.shotSoFar();

      expect(session.endForSaving()).toBe(shot);
    });
  });
});
