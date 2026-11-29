import { drainMicrotasks } from './drain-microtasks';

/** Mocked time that runs promise callbacks between timers, as fakeAsync did. */
export interface FakeClock {
  /** Advances by `ms`, running each due timer in turn. */
  tick(ms?: number): Promise<void>;
  /** Runs timers until none is left, also those the timers start. */
  flush(): Promise<void>;
  uninstall(): void;
}

const MAX_FLUSH_TURNS = 1000;

/**
 * Installs `jasmine.clock()` with a mocked Date. Unlike its own tick(), the
 * returned tick() and flush() let the promise callbacks run before and after
 * every timer, so a timer that an awaited step starts runs in the same call.
 */
export function installFakeClock(): FakeClock {
  const clock = jasmine.clock().install();
  clock.mockDate();
  // When each timer that has not run yet is due.
  const due = new Map<number, number>();
  type Schedule = (handler: () => void, delay: number) => number;
  const setTimeout: Schedule = window.setTimeout.bind(window);
  const setInterval: Schedule = window.setInterval.bind(window);
  const clearTimeout = window.clearTimeout.bind(window);
  const clearInterval = window.clearInterval.bind(window);

  window.setTimeout = ((
    handler: (...args: unknown[]) => void,
    delay = 0,
    ...args: unknown[]
  ) => {
    const id = setTimeout(() => {
      due.delete(id);
      handler(...args);
    }, delay);
    due.set(id, Date.now() + delay);
    return id;
  }) as typeof window.setTimeout;
  window.setInterval = ((
    handler: (...args: unknown[]) => void,
    delay = 0,
    ...args: unknown[]
  ) => {
    const id = setInterval(() => {
      due.set(id, Date.now() + delay);
      handler(...args);
    }, delay);
    due.set(id, Date.now() + delay);
    return id;
  }) as typeof window.setInterval;
  window.clearTimeout = (id?: number) => {
    due.delete(id);
    clearTimeout(id);
  };
  window.clearInterval = (id?: number) => {
    due.delete(id);
    clearInterval(id);
  };

  const nextDue = () => Math.min(...due.values());

  return {
    async tick(ms = 0) {
      const target = Date.now() + ms;
      await drainMicrotasks();
      while (due.size > 0 && nextDue() <= target) {
        clock.tick(Math.max(0, nextDue() - Date.now()));
        await drainMicrotasks();
      }
      clock.tick(target - Date.now());
      await drainMicrotasks();
    },
    async flush() {
      await drainMicrotasks();
      for (let turn = 0; due.size > 0; turn++) {
        if (turn === MAX_FLUSH_TURNS) {
          throw new Error(`flush: timers still pending after ${turn} turns`);
        }
        clock.tick(Math.max(0, nextDue() - Date.now()));
        await drainMicrotasks();
      }
    },
    uninstall() {
      due.clear();
      clock.uninstall();
    },
  };
}
