import {
  advance,
  installFakeClock,
  suspendFor,
  uninstallFakeClock,
  useFakeClock,
} from '../../test-utils/fake-clock';
import { NEW_TIMER_STATUS } from '../rules/timer-status';
import { ClockPace, SessionClock } from '../session-clock';

describe('SessionClock', () => {
  const EVERY_SECOND: ClockPace = { tickMs: 1000, withMilliseconds: false };
  const EVERY_10_MS: ClockPace = { tickMs: 10, withMilliseconds: true };

  let clock: SessionClock;
  /** Every tick: when it came, in ms since the clock was made, and its time. */
  let ticks: [at: number, seconds: number, milliseconds: number][];

  useFakeClock();

  beforeEach(() => make(() => EVERY_SECOND));

  // The fake clock fails a test that leaves a tick behind.
  afterEach(() => clock.dispose());

  function make(pace: () => ClockPace): void {
    clock?.dispose();
    clock = new SessionClock(pace);
    ticks = [];
    const begin = Date.now();
    clock.ticks$.subscribe(({ seconds, milliseconds }) =>
      ticks.push([Date.now() - begin, seconds, milliseconds]),
    );
  }

  it('counts nothing before its start', async () => {
    await advance(3000);

    expect(clock.status()).toEqual(NEW_TIMER_STATUS);
    expect(clock.seconds()).toBe(0);
    expect(clock.elapsed()).toBe(0);
    expect(ticks).toEqual([]);
  });

  it('ticks once a second from its start on', async () => {
    await advance(300);
    clock.start();
    expect(clock.status()).toEqual({
      running: true,
      started: true,
      hasTime: false,
      hours: false,
    });

    await advance(2400);

    expect(ticks).toEqual([
      [1300, 1, 0],
      [2300, 2, 0],
    ]);
    expect(clock.seconds()).toBe(2);
    expect(clock.status().hasTime).toBeTrue();
  });

  it('takes the milliseconds with each tick when it counts them', async () => {
    make(() => EVERY_10_MS);
    clock.start({ seconds: 4, milliseconds: 985 });

    await advance(25);

    expect(ticks).toEqual([
      [10, 4, 995],
      [20, 5, 5],
    ]);
    expect(clock.now()).toEqual({ seconds: 5, milliseconds: 5 });
  });

  it('gives the exact milliseconds between two ticks and once it stands, beside the seconds it shows', async () => {
    clock.start();
    await advance(2400);
    expect(clock.elapsed()).toBe(2400);

    clock.pause();
    await advance(5000);
    expect(clock.elapsed()).toBe(2400);
    expect(clock.now()).toEqual({ seconds: 2, milliseconds: 0 });

    clock.resume();
    await advance(100);
    // It stays for a view that is still closing.
    clock.dispose();
    await advance(5000);
    expect(clock.elapsed()).toBe(2500);
  });

  it('shows the exact time of a pause where milliseconds count, and tells it with a last tick', async () => {
    make(() => ({ tickMs: 1000, withMilliseconds: true }));
    let running: boolean;
    clock.ticks$.subscribe(() => (running = clock.status().running));
    clock.start();
    await advance(5400);

    clock.pause();
    await advance(3000);

    expect(ticks.slice(4)).toEqual([
      [5000, 5, 0],
      [5400, 5, 400],
    ]);
    expect(running).toBeFalse();
    expect(clock.now()).toEqual({ seconds: 5, milliseconds: 400 });
    expect(clock.elapsed()).toBe(5400);
  });

  describe('with a tick that comes late', () => {
    /** The time goes on for `ms` in which no tick can come: one that is due meanwhile comes late. */
    const holdUp = (ms: number) => suspendFor(ms);

    it('has the ones after it in time again', async () => {
      clock.start();
      await advance(900);
      holdUp(300);
      await advance(2900);

      expect(ticks).toEqual([
        [1300, 1, 0],
        [2000, 2, 0],
        [3000, 3, 0],
        [4000, 4, 0],
      ]);
    });

    it('goes on after a pause as it did before, in time with where it went on', async () => {
      clock.start();
      await advance(2400);
      clock.pause();
      await advance(1000);
      clock.resume();
      await advance(900);
      holdUp(300);
      await advance(1000);

      expect(ticks.slice(2)).toEqual([
        [4700, 3, 0],
        [5400, 4, 0],
      ]);
    });

    it('has one tick for all the seconds in which none could come', async () => {
      clock.start();
      await advance(900);
      holdUp(5300);
      await advance(1000);

      expect(ticks).toEqual([
        [6300, 6, 0],
        [7000, 7, 0],
      ]);
    });

    for (const { counts, pace, time } of [
      {
        counts: 'whole seconds',
        pace: EVERY_SECOND,
        time: { seconds: 2, milliseconds: 0 },
      },
      {
        counts: 'milliseconds',
        pace: EVERY_10_MS,
        time: { seconds: 2, milliseconds: 45 },
      },
    ]) {
      it(`shows its true time when it stops before that, and tells it once (${counts})`, async () => {
        make(() => pace);
        clock.start();
        await advance(1995);
        holdUp(50);
        const { length } = ticks;

        clock.pause();
        expect(clock.now()).toEqual(time);
        await advance(3000);
        expect(ticks.slice(length)).toEqual([
          [2045, time.seconds, time.milliseconds],
        ]);
        expect(clock.elapsed()).toBe(2045);
      });
    }
  });

  for (const { counts, pace, time } of [
    {
      counts: 'whole seconds',
      pace: EVERY_SECOND,
      time: { seconds: 3, milliseconds: 0 },
    },
    {
      counts: 'milliseconds',
      pace: EVERY_10_MS,
      time: { seconds: 3, milliseconds: 100 },
    },
  ]) {
    it(`shows its true time when it stops again after a pause in the middle of a second (${counts})`, async () => {
      make(() => pace);
      clock.start();
      await advance(2400);
      clock.pause();
      await advance(5000);
      clock.resume();
      await advance(700);

      clock.pause();
      expect(clock.now()).toEqual(time);
      expect(clock.elapsed()).toBe(3100);
    });
  }

  it('says nothing more when it stops in the second it shows, where only seconds count', async () => {
    clock.start();
    await advance(2999);
    const { length } = ticks;
    clock.pause();
    expect(clock.seconds()).toBe(2);
    expect(ticks.length).toBe(length);
  });

  it('has the time of a tick in its signals before it says so', async () => {
    const seen: [number, boolean][] = [];
    clock.ticks$.subscribe(() =>
      seen.push([clock.seconds(), clock.status().hasTime]),
    );
    clock.start();

    await advance(2000);

    expect(seen).toEqual([
      [1, true],
      [2, true],
    ]);
  });

  it('keeps the same status while only the time runs on, so nothing renders anew', async () => {
    clock.start();
    await advance(1000);
    const status = clock.status();

    await advance(5000);

    expect(clock.seconds()).toBe(6);
    expect(clock.status()).toBe(status);
  });

  it('has a time to reset from its first whole second on', async () => {
    make(() => EVERY_10_MS);
    clock.start();
    await advance(990);
    expect(clock.status().hasTime).toBeFalse();

    await advance(10);

    expect(clock.status().hasTime).toBeTrue();
  });

  it('says from one hour on that the time has hours', async () => {
    clock.start({ seconds: 3599, milliseconds: 0 });
    expect(clock.status().hours).toBeFalse();

    await advance(1000);

    expect(clock.status().hours).toBeTrue();
  });

  it('leaves a pause out, and goes on from the exact time it was paused at', async () => {
    clock.start();
    await advance(2400);
    clock.pause();
    expect(clock.status()).toEqual({
      running: false,
      started: true,
      hasTime: true,
      hours: false,
    });
    await advance(5000);
    expect(clock.seconds()).toBe(2);

    clock.resume();
    await advance(1000);

    expect(clock.elapsed()).toBe(3400);
    expect(ticks).toEqual([
      [1000, 1, 0],
      [2000, 2, 0],
      [8400, 3, 0],
    ]);
  });

  it('is new again after a reset', async () => {
    clock.start({ seconds: 30, milliseconds: 500 });
    await advance(1000);

    clock.reset();
    await advance(3000);
    expect(clock.status()).toEqual(NEW_TIMER_STATUS);
    expect(clock.now()).toEqual({ seconds: 0, milliseconds: 0 });
    expect(ticks.length).toBe(1);

    clock.start();
    await advance(1000);
    expect(clock.elapsed()).toBe(1000);
  });

  it('counts on from a time it shows, also one without milliseconds as of an old brew', async () => {
    clock.show({ seconds: 95, milliseconds: 950 });
    expect(clock.status()).toEqual({ ...NEW_TIMER_STATUS, hasTime: true });
    clock.start();
    await advance(1000);
    expect(clock.elapsed()).toBe(96_950);
    // They stay where only the seconds count.
    expect(clock.now()).toEqual({ seconds: 96, milliseconds: 950 });

    clock.reset();
    clock.show({ seconds: 95, milliseconds: undefined });
    clock.start();
    await advance(1000);
    expect(clock.elapsed()).toBe(96_000);

    clock.reset();
    clock.show({ seconds: null, milliseconds: null });
    clock.start();
    await advance(1000);
    expect(clock.elapsed()).toBe(1000);
  });

  it('goes on from a time that is set while it runs and while it is paused', async () => {
    clock.start();
    await advance(2000);

    clock.set({ seconds: 20, milliseconds: 0 });
    expect(clock.seconds()).toBe(20);
    await advance(3000);
    expect(clock.seconds()).toBe(23);

    clock.pause();
    await advance(5000);
    clock.set({ seconds: 75, milliseconds: 250 });
    await advance(5000);
    expect(clock.now()).toEqual({ seconds: 75, milliseconds: 250 });
    clock.resume();
    await advance(2000);
    expect(clock.elapsed()).toBe(77_250);
  });

  it('keeps its own count under a time it only shows', async () => {
    clock.start();
    await advance(2000);

    clock.show({ seconds: 28, milliseconds: 500 });
    expect(clock.seconds()).toBe(28);
    await advance(1000);
    expect(clock.seconds()).toBe(3);

    clock.pause();
    await advance(5000);
    clock.show({ seconds: 28, milliseconds: 500 });
    expect(clock.elapsed()).toBe(3000);
    clock.resume();
    await advance(1000);
    expect(clock.seconds()).toBe(4);
  });

  it('asks at every start and resume how finely it counts', async () => {
    let pace = EVERY_SECOND;
    make(() => pace);
    clock.start();
    await advance(1000);
    clock.pause();
    await advance(1000);

    pace = EVERY_10_MS;
    clock.resume();
    await advance(20);

    expect(ticks).toEqual([
      [1000, 1, 0],
      [2010, 1, 10],
      [2020, 1, 20],
    ]);
  });

  it('counts and ticks no more once it is disposed of, also when it is started again', async () => {
    const complete = jasmine.createSpy('complete');
    clock.ticks$.subscribe({ complete });
    clock.start();
    await advance(1000);

    clock.dispose();
    clock.dispose();
    clock.start();
    clock.resume();
    await advance(5000);

    expect(clock.status().running).toBeFalse();
    expect(ticks).toEqual([[1000, 1, 0]]);
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it('ticks once a second after a quick pause and resume', async () => {
    clock.start();
    await advance(2400);
    clock.pause();
    await advance(200);
    clock.resume();
    await advance(2000);

    expect(ticks.slice(2)).toEqual([
      [3600, 3, 0],
      [4600, 4, 0],
    ]);
  });

  it('ticks once a second when it starts over while it runs', async () => {
    clock.start();
    await advance(2400);
    clock.reset();
    clock.start();
    await advance(2000);
    clock.start();
    await advance(1000);

    expect(ticks.slice(2)).toEqual([
      [3400, 1, 0],
      [4400, 2, 0],
      [5400, 3, 0],
    ]);
  });

  it('lets no tick wait once it stands', async () => {
    const stops: Record<string, () => void> = {
      pause: () => clock.pause(),
      reset: () => clock.reset(),
      dispose: () => clock.dispose(),
    };
    for (const [name, stop] of Object.entries(stops)) {
      clock.start();
      await advance(1500);

      stop();

      expect(uninstallFakeClock).withContext(name).not.toThrow();
      installFakeClock();
    }
  });

  it('leaves the whole pause out when it is paused twice', async () => {
    clock.start();
    await advance(2000);
    clock.pause();
    await advance(3000);
    clock.pause();
    await advance(1000);
    clock.resume();

    expect(clock.elapsed()).toBe(2000);
  });

  it('leaves a pause out once when it is resumed twice', async () => {
    clock.start();
    await advance(2000);
    clock.pause();
    await advance(3000);
    clock.resume();
    clock.resume();

    expect(clock.elapsed()).toBe(2000);
  });

  it('counts on undisturbed when it is resumed while it runs', async () => {
    clock.start({ seconds: 10, milliseconds: 0 });
    await advance(2400);

    clock.resume();
    expect(clock.elapsed()).toBe(12_400);
    await advance(600);

    expect(ticks.slice(2)).toEqual([[3000, 13, 0]]);
  });

  it('knows when it was first started, whatever pauses follow, until it is reset', async () => {
    const madeAt = Date.now();
    expect(clock.beganAt()).toBeUndefined();
    await advance(1000);
    clock.start();
    await advance(2000);
    clock.pause();
    await advance(5000);
    clock.resume();
    expect(clock.beganAt()).toBe(madeAt + 1000);

    clock.reset();
    expect(clock.beganAt()).toBeUndefined();
  });

  describe('that has the time of a shot from before', () => {
    const load = (canGoOn: boolean) =>
      clock.load({ seconds: 28, milliseconds: 340 }, { beganAt: 7, canGoOn });

    it('stands as in its pause where that can go on', async () => {
      load(true);
      expect(clock.status().started).toBeTrue();

      clock.resume();
      await advance(2000);

      expect(clock.elapsed()).toBe(30_340);
      expect(clock.beganAt()).toBe(7);
    });

    it('only shows it otherwise, also where it had counted another one', async () => {
      clock.start();
      await advance(3000);
      load(false);
      await advance(3000);

      expect(clock.now()).toEqual({ seconds: 28, milliseconds: 340 });
      expect(clock.status()).toEqual(
        jasmine.objectContaining({ running: false, started: false }),
      );
      expect(clock.beganAt()).toBe(7);
    });
  });

  it('counts from zero when it is resumed after a reset', async () => {
    clock.start();
    await advance(5400);
    clock.pause();

    clock.reset();
    clock.resume();
    expect(clock.elapsed()).toBe(0);
    await advance(1000);

    expect(clock.seconds()).toBe(1);
  });

  it('stands at once when a listener pauses it in a tick', async () => {
    make(() => EVERY_10_MS);
    clock.ticks$.subscribe(() => clock.pause());
    clock.start();

    await advance(1000);

    expect(clock.status().running).toBeFalse();
    expect(clock.now()).toEqual({ seconds: 0, milliseconds: 10 });
  });
});
