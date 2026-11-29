/**
 * Zone-free stand-ins for fakeAsync, tick, flushMicrotasks and flush.
 *
 * Runs the test with the Jasmine clock installed, Date included as under
 * fakeAsync (debounceTime reads it), and always uninstalls it, also when the
 * test fails. Unlike tick of fakeAsync, jasmine.clock().tick() runs no
 * promise callbacks: await drainMicrotasks() or advance() for that.
 */
export function withMockClock(
  test: () => void | Promise<void>,
): () => Promise<void> {
  return async () => {
    jasmine.clock().install();
    jasmine.clock().mockDate();
    try {
      await test();
    } finally {
      jasmine.clock().uninstall();
    }
  };
}

/**
 * Resolves once every promise callback queued so far, and every one they
 * queue in turn, has run. A message is a task the Jasmine clock does not
 * mock, so this also works while it is installed.
 */
export function drainMicrotasks(): Promise<void> {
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
 * Moves the mocked clock on as tick of fakeAsync does: a millisecond at a
 * time, running the promise callbacks after each, so a timer that a promise
 * callback sets within the time also runs. For timer chains such as a queue
 * that awaits one timer before it sets the next.
 */
export async function advance(ms: number): Promise<void> {
  await drainMicrotasks();
  for (let elapsed = 0; elapsed < ms; elapsed++) {
    jasmine.clock().tick(1);
    await drainMicrotasks();
  }
}
