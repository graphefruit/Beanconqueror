import { computed, signal, type Signal } from '@angular/core';

import {
  inMilliseconds,
  type ClockTime,
} from '../../../brew-session/rules/timer-status';
import {
  SessionClock,
  type ClockPace,
} from '../../../brew-session/session-clock';
import type { FormClocks as TimesOfClocks } from '../../../stores/brews/brew-entry-save-rules';
import type { ClockField, ClockPress } from './told';

/** The whole form is worked out anew with each tick, and nobody reads finer ones. */
const LEAST_TICK_MS = 100;

/** The clocks that take the time of the grinder and of the water while a brew is prepared. */
export class FormClocks {
  private readonly clocks: Readonly<Record<ClockField, SessionClock>>;
  /** Their milliseconds are no signal, so each tick says that there are others. */
  private readonly ticks = signal(0);

  constructor(pace: Signal<ClockPace>) {
    this.clocks = {
      mill_timer: this.clock(pace),
      brew_temperature_time: this.clock(pace),
    };
  }

  /** The times of those that run now: a brew has them only once they stand. */
  public readonly running = computed<TimesOfClocks>(() => {
    this.ticks();
    return Object.fromEntries(
      this.entries()
        .filter(([, clock]) => clock.status().running)
        .map(([field, clock]) => [field, clock.now()]),
    );
  });

  public now(field: ClockField): ClockTime {
    return this.clocks[field].now();
  }

  /**
   * `from` is the time in its field, which can have been typed; it counts on from there. Where
   * that is its own, it does so from the exact time, as a field can show whole seconds only.
   */
  public press(field: ClockField, press: ClockPress, from: ClockTime): void {
    const clock = this.clocks[field];
    switch (press) {
      case 'start':
        return inMilliseconds(from) === inMilliseconds(clock.now())
          ? clock.resume()
          : clock.start(from);
      case 'pause':
        return clock.pause();
      case 'reset':
        return clock.reset();
    }
  }

  /** All of them stand at 0, as for another brew. */
  public reset(): void {
    this.entries().forEach(([, clock]) => clock.reset());
  }

  public dispose(): void {
    this.entries().forEach(([, clock]) => clock.dispose());
  }

  private clock(pace: Signal<ClockPace>): SessionClock {
    const clock = new SessionClock(() => {
      const { tickMs, withMilliseconds } = pace();
      return { tickMs: Math.max(tickMs, LEAST_TICK_MS), withMilliseconds };
    });
    clock.ticks$.subscribe(() => this.ticks.update((ticks) => ticks + 1));
    return clock;
  }

  private entries(): [ClockField, SessionClock][] {
    return Object.entries(this.clocks) as [ClockField, SessionClock][];
  }
}
