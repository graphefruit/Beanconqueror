/**
 * Resolves once every pending promise callback has run, chains of them
 * included, like `flushMicrotasks()` of fakeAsync but without zone.js.
 * Waits for a message of a MessageChannel: a macrotask that
 * `jasmine.clock()` does not hold back and that runs no timer.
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
