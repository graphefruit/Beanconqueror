/**
 * Zone-free stand-ins for fakeAsync, tick and flushMicrotasks, on Jasmine's
 * mock clock. They work with and without zone.js.
 */

/**
 * Installs Jasmine's mock clock, `Date` included, for each test of the
 * surrounding describe block, as fakeAsync did for one test.
 */
export function useFakeClock(): void {
  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate();
  });
  afterEach(() => jasmine.clock().uninstall());
}

/**
 * Lets every promise callback run that is queued now or queues another one.
 * Waits for a real macrotask, which no mock clock replaces.
 */
export function flushMicrotasks(): Promise<void> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      resolve();
    };
    channel.port2.postMessage(undefined);
  });
}

/**
 * Moves the mock clock on by `ms` like fakeAsync's tick: the promise callbacks
 * a timer queues run before the next millisecond, so promise chains that wait
 * for timers in turn come through.
 */
export async function tick(ms = 0): Promise<void> {
  await flushMicrotasks();
  jasmine.clock().tick(0);
  await flushMicrotasks();
  for (let elapsed = 0; elapsed < ms; elapsed++) {
    jasmine.clock().tick(1);
    await flushMicrotasks();
  }
}

/**
 * Moves the mock clock on, as `tick` does, until `promise` has settled, like
 * fakeAsync's flush for the timers it waits for. Fails after `maxMs`.
 */
export async function settle<T>(
  promise: Promise<T>,
  maxMs = 60_000,
): Promise<T> {
  let settled = false;
  promise.then(
    () => (settled = true),
    () => (settled = true),
  );
  await tick();
  for (let elapsed = 0; !settled && elapsed < maxMs; elapsed++) {
    await tick(1);
  }
  if (!settled) {
    throw new Error(`Still pending after ${maxMs} ms on the mock clock`);
  }
  return promise;
}
