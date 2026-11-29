import { drainMicrotasks } from '../drain-microtasks';

describe('drainMicrotasks', () => {
  it('waits for a chain of promise callbacks', async () => {
    const steps: number[] = [];
    void Promise.resolve()
      .then(() => steps.push(1))
      .then(() => Promise.resolve())
      .then(() => steps.push(2));

    await drainMicrotasks();

    expect(steps).toEqual([1, 2]);
  });

  it('runs no timer while the clock is mocked', async () => {
    jasmine.clock().install();
    try {
      const timer = jasmine.createSpy('timer');
      setTimeout(timer);

      await drainMicrotasks();

      expect(timer).not.toHaveBeenCalled();
    } finally {
      jasmine.clock().uninstall();
    }
  });
});
