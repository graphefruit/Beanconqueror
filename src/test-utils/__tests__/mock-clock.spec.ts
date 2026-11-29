import { advance, drainMicrotasks, withMockClock } from '../mock-clock';

describe('withMockClock', () => {
  it(
    'runs timers only when the clock ticks',
    withMockClock(() => {
      const fired = jasmine.createSpy('fired');
      setTimeout(fired, 100);

      jasmine.clock().tick(99);
      expect(fired).not.toHaveBeenCalled();
      jasmine.clock().tick(1);
      expect(fired).toHaveBeenCalled();
    }),
  );

  it(
    'moves the date with the clock',
    withMockClock(() => {
      const start = Date.now();

      jasmine.clock().tick(1000);

      expect(Date.now() - start).toBe(1000);
    }),
  );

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

describe('drainMicrotasks', () => {
  it(
    'runs chained promise callbacks, also with a mocked clock',
    withMockClock(async () => {
      let steps = 0;
      void Promise.resolve()
        .then(() => steps++)
        .then(() => Promise.resolve())
        .then(() => steps++);

      await drainMicrotasks();

      expect(steps).toBe(2);
    }),
  );
});

describe('advance', () => {
  it(
    'runs a timer that a promise sets after an earlier timer',
    withMockClock(async () => {
      const wait = (ms: number) =>
        new Promise<void>((resolve) => setTimeout(resolve, ms));
      let done = false;
      void wait(10)
        .then(() => wait(10))
        .then(() => (done = true));

      await advance(19);
      expect(done).toBeFalse();
      await advance(1);
      expect(done).toBeTrue();
    }),
  );
});
