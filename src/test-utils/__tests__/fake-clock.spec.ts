import {
  advance,
  discardPendingTimers,
  drainMicrotasks,
  flushTimers,
  installFakeClock,
  pendingTimers,
  settle,
  suspendFor,
  uninstallFakeClock,
  useFakeClock,
  useRunningClock,
  withMockClock,
} from '../fake-clock';

/** Waits for a timer after a promise step, and starts one after that. */
async function twoSteps(log: string[]): Promise<void> {
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 100));
  log.push('first');
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 100));
  log.push('second');
}

describe('fake clock', () => {
  useFakeClock();

  it('runs a timer that a promise callback starts within the same advance', async () => {
    const log: string[] = [];
    void twoSteps(log);

    await advance(199);
    expect(log).toEqual(['first']);

    await advance(1);
    expect(log).toEqual(['first', 'second']);
  });

  it('advances the mocked date with the timers', async () => {
    const start = Date.now();
    let seenAt = 0;
    setTimeout(() => (seenAt = Date.now()), 300);

    await advance(1000);

    expect(seenAt - start).toBe(300);
    expect(Date.now() - start).toBe(1000);
  });

  it('goes on while it is suspended, but each timer waits as long as before', async () => {
    const start = Date.now();
    let seenAt = 0;
    setTimeout(() => (seenAt = Date.now()), 300);
    await advance(200);

    suspendFor(5000);
    expect(Date.now() - start).toBe(5200);

    await advance(99);
    expect(seenAt).toBe(0);
    await advance(1);
    expect(seenAt - start).toBe(5300);
  });

  it('runs no timer that was cleared', async () => {
    const timer = jasmine.createSpy('timer');
    clearTimeout(setTimeout(timer, 10));
    const interval = setInterval(timer, 10);
    clearInterval(interval);

    await flushTimers();

    expect(timer).not.toHaveBeenCalled();
  });

  it('runs the other timers of a moment in which one clears another', () => {
    const ran: string[] = [];
    const note = (name: string) => () => ran.push(name);
    setTimeout(() => {
      ran.push('first');
      // Twice, as where a function that detaches and a destroy hook both do it.
      for (let time = 0; time < 2; time++) {
        clearTimeout(second);
        clearInterval(third);
      }
    }, 10);
    const second = setTimeout(note('second'), 10);
    const third = setInterval(note('third'), 10);
    setTimeout(note('fourth'), 10);

    // In place of advance(), which would wait for a lost timer for ever.
    jasmine.clock().tick(10);
    jasmine.clock().tick(10);

    expect(ran).toEqual(['first', 'fourth']);
  });

  it('runs an interval until it is cleared', async () => {
    let runs = 0;
    const interval = setInterval(() => {
      runs++;
      if (runs === 3) {
        clearInterval(interval);
      }
    }, 1000);

    await flushTimers();

    expect(runs).toBe(3);
  });

  it('tells which timers are pending and where they were started', async () => {
    setTimeout(() => undefined, 300);
    const interval = setInterval(() => undefined, 1000);

    await advance(100);
    expect(pendingTimers()).toEqual([
      jasmine.stringMatching(/^200 ms, started at .+/),
      jasmine.stringMatching(/^900 ms, started at .+/),
    ]);

    await advance(200);
    clearInterval(interval);
    expect(pendingTimers()).toEqual([]);
  });

  it('flushes until no timer is left', async () => {
    const log: string[] = [];
    void twoSteps(log);

    await flushTimers();

    expect(log).toEqual(['first', 'second']);
  });

  it('fails an advance in which a timer throws', async () => {
    setTimeout(() => {
      throw new Error('broken timer');
    }, 10);

    await expectAsync(advance(10)).toBeRejectedWithError('broken timer');
  });

  it('stops flushing a timer that never ends', async () => {
    setInterval(() => undefined, 1);

    await expectAsync(flushTimers()).toBeRejectedWithError(/still pending/);
    discardPendingTimers();
  });

  it('settles a promise that waits for timers', async () => {
    const log: string[] = [];

    await settle(twoSteps(log));

    expect(log).toEqual(['first', 'second']);
  });

  it('gives up on a promise that never settles', async () => {
    await expectAsync(
      settle(new Promise(() => undefined), 5),
    ).toBeRejectedWithError(/Still pending/);
  });

  it('runs no timer while it drains the microtasks', async () => {
    const steps: number[] = [];
    const timer = jasmine.createSpy('timer');
    setTimeout(timer);
    void Promise.resolve()
      .then(() => steps.push(1))
      .then(() => Promise.resolve())
      .then(() => steps.push(2));

    await drainMicrotasks();

    expect(steps).toEqual([1, 2]);
    expect(timer).not.toHaveBeenCalled();
    discardPendingTimers();
  });
});

describe('withMockClock', () => {
  it(
    'runs timers only when the clock advances',
    withMockClock(async () => {
      const fired = jasmine.createSpy('fired');
      setTimeout(fired, 100);

      await advance(99);
      expect(fired).not.toHaveBeenCalled();
      await advance(1);
      expect(fired).toHaveBeenCalled();
    }),
  );

  it('fails when the spec leaves a timer pending', async () => {
    await expectAsync(
      withMockClock(() => {
        setTimeout(() => undefined, 100);
      })(),
    ).toBeRejectedWithError(/1 timer\(s\) still pending/);
  });

  it('uninstalls the clock also when the test fails', async () => {
    await expectAsync(
      withMockClock(() => {
        throw new Error('failed');
      })(),
    ).toBeRejectedWithError('failed');

    await expectAsync(
      new Promise((resolve) => setTimeout(resolve, 0)),
    ).toBeResolved();
  });
});

describe('useRunningClock', () => {
  useRunningClock();

  it('lets a spec await what comes after a pause of an hour', async () => {
    const start = Date.now();
    const log: string[] = [];

    void twoSteps(log);
    await new Promise((resolve) => setTimeout(resolve, 60 * 60 * 1000));

    expect(log).toEqual(['first', 'second']);
    expect(Date.now() - start).toBe(60 * 60 * 1000);
  });

  it('runs the timers when they are due, each with what the one before has started', async () => {
    const start = Date.now();
    const ran: [name: string, ms: number][] = [];
    const note = (name: string) => ran.push([name, Date.now() - start]);
    const interval = setInterval(() => note('interval'), 400);
    setTimeout(() => {
      note('timer');
      void Promise.resolve().then(() => setTimeout(() => note('after it'), 50));
    }, 500);

    await new Promise((resolve) => setTimeout(resolve, 1000));
    clearInterval(interval);

    expect(ran).toEqual([
      ['interval', 400],
      ['timer', 500],
      ['after it', 550],
      ['interval', 800],
    ]);
  });

  it('gives each of the timers of one moment a turn, with its promise callbacks', async () => {
    const ran: string[] = [];
    setTimeout(() => {
      ran.push('first');
      void Promise.resolve().then(() => ran.push('promise of the first'));
      setTimeout(() => ran.push('started by the first'));
    }, 500);
    setTimeout(() => ran.push('second'), 500);

    await new Promise((resolve) => setTimeout(resolve, 501));

    expect(ran).toEqual([
      'first',
      'promise of the first',
      'second',
      'started by the first',
    ]);
  });

  it('runs no timer that one of the same moment clears', async () => {
    const ran: string[] = [];
    setTimeout(() => {
      ran.push('first');
      clearTimeout(second);
      clearInterval(third);
    }, 500);
    const second = setTimeout(() => ran.push('second'), 500);
    const third = setInterval(() => ran.push('third'), 500);
    setTimeout(() => ran.push('fourth'), 500);

    await new Promise((resolve) => setTimeout(resolve, 2000));

    expect(ran).toEqual(['first', 'fourth']);
  });

  it('reports a timer that throws, and runs the others all the same', async () => {
    const broken = new Error('broken timer');
    await jasmine.spyOnGlobalErrorsAsync(async (reported) => {
      setTimeout(() => {
        throw broken;
      }, 500);

      await new Promise((resolve) => setTimeout(resolve, 500));

      expect(reported).toHaveBeenCalledOnceWith(broken);
    });
  });
});

describe('uninstallFakeClock', () => {
  it('fails on a pending interval and still uninstalls the clock', async () => {
    installFakeClock();
    setInterval(() => undefined, 10);

    expect(() => uninstallFakeClock()).toThrowError(
      /1 timer\(s\) still pending/,
    );
    await expectAsync(
      new Promise((resolve) => setTimeout(resolve, 0)),
    ).toBeResolved();
  });

  it('names where a pending timer was started', () => {
    installFakeClock();
    function startsAForgottenTimer(): void {
      setTimeout(() => undefined, 250);
    }
    startsAForgottenTimer();

    expect(() => uninstallFakeClock()).toThrowError(
      /due in 250 ms, started at .*startsAForgottenTimer/,
    );
  });

  it('names the place by its line in the sources', () => {
    installFakeClock();
    setTimeout(() => undefined, 250);

    expect(() => uninstallFakeClock()).toThrowError(
      /started at .*\/test-utils\/__tests__\/fake-clock\.spec\.ts:\d+/,
    );
  });

  it('passes once the pending timers are discarded', async () => {
    installFakeClock();
    const timer = jasmine.createSpy('timer');
    setTimeout(timer, 10);
    setInterval(timer, 10);

    discardPendingTimers();

    await advance(100);
    expect(timer).not.toHaveBeenCalled();
    expect(() => uninstallFakeClock()).not.toThrow();
  });
});
