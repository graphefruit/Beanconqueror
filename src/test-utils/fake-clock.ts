/**
 * Zone-free stand-ins for fakeAsync and its tick(), flush() and
 * flushMicrotasks(), built on jasmine's mock clock.
 */

/** When each timer of the installed clock that has not run yet is due. */
let due = new Map<number, number>();
/**
 * The stack each pending timer was started from, to name the one a spec leaves
 * behind. It is written out only then: mapping it to the sources takes far
 * longer than most timers do, and nearly every timer runs or is cleared.
 */
let startedAt = new Map<number, Error>();

const MAX_FLUSH_TURNS = 1000;

/**
 * Installs jasmine's mock clock for the current spec, Date included as under
 * fakeAsync, and keeps track of the pending timers for advance() and
 * flushTimers(). Remove it with uninstallFakeClock(). Animation frames
 * stay real: Ionic renders in them, and a frame the clock drops would stop its
 * rendering for all later specs.
 * `whenDue` gets each timer once its moment has come; by default it runs then.
 */
export function installFakeClock(
  whenDue: (timer: () => void) => void = (timer) => timer(),
): void {
  jasmine.clock().install().mockDate();
  due = new Map();
  startedAt = new Map();
  const timers = due;
  const origins = startedAt;
  type Schedule = (handler: () => void, delay: number) => number;
  const handOver =
    (schedule: Schedule): Schedule =>
    (timer, delay) =>
      schedule(() => whenDue(timer), delay);
  const setTimeout = handOver(window.setTimeout.bind(window));
  const setInterval = handOver(window.setInterval.bind(window));
  const clearTimeout = window.clearTimeout.bind(window);
  const clearInterval = window.clearInterval.bind(window);

  window.setTimeout = ((
    handler: (...args: unknown[]) => void,
    delay = 0,
    ...args: unknown[]
  ) => {
    const id = setTimeout(() => {
      const cleared = !timers.delete(id);
      origins.delete(id);
      if (!cleared) {
        handler(...args);
      }
    }, delay);
    timers.set(id, Date.now() + delay);
    origins.set(id, new Error());
    return id;
  }) as typeof window.setTimeout;
  window.setInterval = ((
    handler: (...args: unknown[]) => void,
    delay = 0,
    ...args: unknown[]
  ) => {
    const id = setInterval(() => {
      if (!timers.has(id)) {
        clearInterval(id);
        return;
      }
      timers.set(id, Date.now() + delay);
      handler(...args);
    }, delay);
    timers.set(id, Date.now() + delay);
    origins.set(id, new Error());
    return id;
  }) as typeof window.setInterval;
  window.clearTimeout = ((id?: number) =>
    forget(id, clearTimeout)) as typeof window.clearTimeout;
  window.clearInterval = ((id?: number) =>
    forget(id, clearInterval)) as typeof window.clearInterval;
}

/**
 * When a timer clears one that is due at the same moment, jasmine drops the
 * others of that moment as well. So such a one stays with jasmine, and does
 * nothing when its turn comes.
 */
function forget(id: number | undefined, clear: (id?: number) => void): void {
  const at = due.get(id);
  if (at === undefined) {
    // It has run or was cleared before; jasmine would drop the others again.
    return;
  }
  due.delete(id);
  startedAt.delete(id);
  if (at !== Date.now()) {
    clear(id);
  }
}

/**
 * Drops the pending timers without running them, like fakeAsync's
 * discardPeriodicTasks(), for a spec that leaves timers behind on purpose.
 */
export function discardPendingTimers(): void {
  for (const id of due.keys()) {
    window.clearTimeout(id);
  }
  due.clear();
  startedAt.clear();
}

/** The timers that have not run yet: when each is due and where it was started. */
export function pendingTimers(): string[] {
  return [...due].map(
    ([id, at]) =>
      `${at - Date.now()} ms, started at ${callerIn(startedAt.get(id))}`,
  );
}

/** The first caller outside this file. */
function callerIn({ stack }: Error): string {
  return (
    stack
      ?.split('\n')
      .slice(1)
      .find((line) => !line.includes('/fake-clock.ts:'))
      ?.trim()
      .replace(/^at /, '') ?? 'unknown'
  );
}

/**
 * Uninstalls the fake clock and fails, as fakeAsync did, when timers are still
 * pending: a timer the code under test forgets to clear would otherwise go
 * unnoticed. Call discardPendingTimers() first where that is intended.
 */
export function uninstallFakeClock(): void {
  const dueIn = pendingTimers();
  due = new Map();
  startedAt = new Map();
  jasmine.clock().uninstall();
  if (dueIn.length > 0) {
    throw new Error(
      `${dueIn.length} timer(s) still pending when the fake clock was ` +
        `uninstalled, due in ${dueIn.join('; ')}`,
    );
  }
}

/** Installs the fake clock for each spec of the surrounding describe. */
export function useFakeClock(): void {
  beforeEach(() => installFakeClock());
  afterEach(() => uninstallFakeClock());
}

/**
 * Lets each pause of the app pass at once in the specs of the surrounding
 * describe: once nothing else is left to do, the clock goes on to the next
 * timer by itself, and Date with it. So a spec awaits what the app does after
 * a pause without waiting for it, and the timers still run in their order.
 * What waits for the screen, a file or the network takes as long as before, so
 * this is not for specs in which timers and frames have to keep pace.
 */
export function useRunningClock(): void {
  let stop: () => void;
  beforeEach(() => {
    stop = runClock();
  });
  afterEach(() => {
    stop();
    discardPendingTimers();
    uninstallFakeClock();
  });
}

/**
 * Installs the fake clock and goes from timer to timer until the returned
 * function is called. As in a browser, each timer has a turn of its own: its
 * promise callbacks run before the next one, also when both are due at the same
 * moment, and one that throws does not keep the others from running. jasmine's
 * tick() runs all timers of a moment in one go. Its autoTick() would do, but
 * Karma runs the jasmine 4.6 that karma-jasmine brings along, which has none,
 * and not the newer one of package.json.
 */
function runClock(): () => void {
  const realTimeout = window.setTimeout.bind(window);
  const waiting: (() => void)[] = [];
  let runs = true;
  installFakeClock((timer) => waiting.push(timer));

  async function nextTurn(): Promise<void> {
    // The message keeps the browser from holding back a chain of timeouts.
    await drainMicrotasks();
    realTimeout(takeTurn);
  }

  function takeTurn(): void {
    if (!runs) {
      return;
    }
    if (waiting.length === 0 && due.size > 0) {
      jasmine.clock().tick(Math.max(0, nextDue() - Date.now()));
    }
    try {
      waiting.shift()?.();
    } finally {
      void nextTurn();
    }
  }

  void nextTurn();
  return () => {
    runs = false;
  };
}

/**
 * Runs one spec with the fake clock and uninstalls it, also on failure; the
 * spec's own failure takes precedence over pending timers.
 */
export function withMockClock(
  test: () => void | Promise<void>,
): () => Promise<void> {
  return async () => {
    installFakeClock();
    try {
      await test();
    } catch (error) {
      discardPendingTimers();
      uninstallFakeClock();
      throw error;
    }
    uninstallFakeClock();
  };
}

/**
 * What waits for the messages under way, in their order. One channel carries
 * them all: a new one for each took longer than its message.
 */
const drained: (() => void)[] = [];
const drain = new MessageChannel();
drain.port1.onmessage = () => drained.shift()();

/**
 * Resolves once every pending promise callback has run, chains of them
 * included. Waits for a message of a MessageChannel: a macrotask that
 * jasmine's clock does not hold back and that runs no timer.
 */
export function drainMicrotasks(): Promise<void> {
  return new Promise((resolve) => {
    drained.push(resolve);
    drain.port2.postMessage(undefined);
  });
}

const nextDue = () => Math.min(...due.values());

/**
 * Advances the fake clock by `ms` like fakeAsync's tick(): runs each due
 * timer in turn with the promise callbacks before and after it, so a timer
 * that an awaited step starts runs in the same call. Only those due at the same
 * moment run in one go, with no callback between them. Rejects when a timer
 * throws.
 */
export async function advance(ms = 0): Promise<void> {
  const target = Date.now() + ms;
  await drainMicrotasks();
  while (due.size > 0 && nextDue() <= target) {
    jasmine.clock().tick(Math.max(0, nextDue() - Date.now()));
    await drainMicrotasks();
  }
  jasmine.clock().tick(target - Date.now());
  await drainMicrotasks();
}

/**
 * Lets `ms` go by in which no timer runs, as while the system holds the app in
 * the background. It is later then, and each timer still has as long to wait
 * as before.
 */
export function suspendFor(ms: number): void {
  jasmine.clock().mockDate(new Date(Date.now() + ms));
  for (const [id, at] of due) {
    due.set(id, at + ms);
  }
}

/** Runs timers until none is left, also those the timers start. */
export async function flushTimers(): Promise<void> {
  await drainMicrotasks();
  for (let turn = 0; due.size > 0; turn++) {
    if (turn === MAX_FLUSH_TURNS) {
      throw new Error(`flushTimers: timers still pending after ${turn} turns`);
    }
    jasmine.clock().tick(Math.max(0, nextDue() - Date.now()));
    await drainMicrotasks();
  }
}

/**
 * Advances the fake clock a millisecond at a time until `promise` has
 * settled, like fakeAsync's flush() for the timers it waits for. Fails after
 * `maxMs`.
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
  await advance();
  for (let elapsed = 0; !settled && elapsed < maxMs; elapsed++) {
    await advance(1);
  }
  if (!settled) {
    throw new Error(`Still pending after ${maxMs} ms on the fake clock`);
  }
  return promise;
}
