import { FakeClock, installFakeClock } from '../fake-clock';

describe('installFakeClock', () => {
  let clock: FakeClock;

  beforeEach(() => {
    clock = installFakeClock();
  });

  afterEach(() => {
    clock.uninstall();
  });

  /** Waits for a timer after a promise step, and starts one after that. */
  async function twoSteps(log: string[]): Promise<void> {
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 100));
    log.push('first');
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 100));
    log.push('second');
  }

  it('runs a timer that a promise callback starts within the same tick', async () => {
    const log: string[] = [];
    void twoSteps(log);

    await clock.tick(199);
    expect(log).toEqual(['first']);

    await clock.tick(1);
    expect(log).toEqual(['first', 'second']);
  });

  it('advances the mocked date with the timers', async () => {
    const start = Date.now();
    let seenAt = 0;
    setTimeout(() => (seenAt = Date.now()), 300);

    await clock.tick(1000);

    expect(seenAt - start).toBe(300);
    expect(Date.now() - start).toBe(1000);
  });

  it('runs no timer that was cleared', async () => {
    const timer = jasmine.createSpy('timer');
    clearTimeout(setTimeout(timer, 10));
    const interval = setInterval(timer, 10);
    clearInterval(interval);

    await clock.flush();

    expect(timer).not.toHaveBeenCalled();
  });

  it('runs an interval until it is cleared', async () => {
    let runs = 0;
    const interval = setInterval(() => {
      runs++;
      if (runs === 3) {
        clearInterval(interval);
      }
    }, 1000);

    await clock.flush();

    expect(runs).toBe(3);
  });

  it('flushes until no timer is left', async () => {
    const log: string[] = [];
    void twoSteps(log);

    await clock.flush();

    expect(log).toEqual(['first', 'second']);
  });

  it('fails a tick in which a timer throws', async () => {
    setTimeout(() => {
      throw new Error('broken timer');
    }, 10);

    await expectAsync(clock.tick(10)).toBeRejectedWithError('broken timer');
  });

  it('stops flushing a timer that never ends', async () => {
    setInterval(() => undefined, 1);

    await expectAsync(clock.flush()).toBeRejectedWithError(/still pending/);
  });
});
