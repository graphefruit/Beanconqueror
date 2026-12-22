import { computed, signal } from '@angular/core';

import { Subject } from 'rxjs';

import {
  sameTimerStatus,
  timerStatus,
  type ClockTime,
} from './rules/timer-status';

/** How finely a clock counts. */
export interface ClockPace {
  /** Milliseconds from one tick to the next. */
  readonly tickMs: number;
  /** A tick takes the milliseconds too; otherwise they stay as they were set. */
  readonly withMilliseconds: boolean;
}

/**
 * Counts the time of a brew, or of one of its steps, without a view. What a
 * view renders from are signals, which change once a second at most; what
 * has to follow every tick listens to `ticks$`.
 */
export class SessionClock {
  private readonly running = signal(false);
  private readonly started = signal(false);
  private readonly shownSeconds = signal(0);
  /** No signal: it can change a hundred times a second. */
  private shownMilliseconds = 0;
  /** When the running clock would have started, had it never been paused. */
  private startedAt = 0;
  /** The exact milliseconds a standing clock resumes from. */
  private held = 0;
  private nextTick: ReturnType<typeof setTimeout> | undefined;
  private disposed = false;
  private readonly ticked = new Subject<ClockTime>();

  public readonly status = computed(
    () =>
      timerStatus({
        seconds: this.shownSeconds(),
        running: this.running(),
        started: this.started(),
      }),
    { equal: sameTimerStatus },
  );
  public readonly seconds = this.shownSeconds.asReadonly();
  /** Each tick with its time, once the signals have it. */
  public readonly ticks$ = this.ticked.asObservable();

  /** @param pace is asked at every start, as the settings can change between two brews. */
  constructor(private readonly pace: () => ClockPace) {}

  /**
   * The time of the last tick, or the one shown since. Its milliseconds are
   * no signal: in a computed or a template they would go stale.
   */
  public now(): ClockTime {
    return {
      seconds: this.shownSeconds(),
      milliseconds: this.shownMilliseconds,
    };
  }

  /** The exact milliseconds of a running clock, for a view that writes them with each frame. */
  public elapsed(): number {
    return this.running()
      ? Date.now() - this.startedAt
      : inMilliseconds(this.now());
  }

  /** Counts on from the time it shows, or from the given one. */
  public start(from: ClockTime = this.now()): void {
    this.set(from);
    this.run();
  }

  /**
   * Stops at the time of the last tick; it resumes from the exact one. The
   * scale, a machine and the user can stop the same brew: the first one counts.
   */
  public pause(): void {
    this.stop();
  }

  public resume(): void {
    if (this.running()) {
      return;
    }
    this.startedAt = Date.now() - this.held;
    this.run();
  }

  public reset(): void {
    this.stop();
    this.started.set(false);
    this.set({ seconds: 0, milliseconds: 0 });
  }

  /** Sets the time to go on from: at once while it runs, after a pause once it resumes. */
  public set(time: ClockTime): void {
    this.show(time);
    this.held = inMilliseconds(time);
    this.startedAt = Date.now() - this.held;
  }

  /** Shows a stored or imported time, which only a new start counts on from. */
  public show(time: ClockTime): void {
    this.shownMilliseconds = time.milliseconds;
    this.shownSeconds.set(time.seconds);
  }

  /**
   * Ends the clock for good, by whoever made it: a machine can go on
   * reporting after the form is gone, and would start it again.
   */
  public dispose(): void {
    this.disposed = true;
    this.stop();
    this.ticked.complete();
  }

  private run(): void {
    if (this.disposed) {
      return;
    }
    this.started.set(true);
    this.running.set(true);
    this.scheduleTick(this.pace());
  }

  private stop(): void {
    if (!this.running()) {
      return;
    }
    this.held = this.elapsed();
    clearTimeout(this.nextTick);
    this.running.set(false);
  }

  /** Takes back the tick still due, so a clock that starts anew never ticks twice. */
  private scheduleTick(pace: ClockPace): void {
    clearTimeout(this.nextTick);
    this.nextTick = setTimeout(() => {
      // Below zero for a moment when the device sets its clock back.
      const elapsed = this.elapsed();
      this.show({
        seconds: Math.trunc(elapsed / 1000),
        milliseconds: pace.withMilliseconds
          ? new Date(elapsed).getUTCMilliseconds()
          : this.shownMilliseconds,
      });
      this.scheduleTick(pace);
      this.ticked.next(this.now());
    }, pace.tickMs);
  }
}

/** An old brew can lack a part of its times. */
function inMilliseconds({ seconds, milliseconds }: ClockTime): number {
  return (seconds || 0) * 1000 + (milliseconds || 0);
}
