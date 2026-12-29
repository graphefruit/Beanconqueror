import { computed, signal } from '@angular/core';

import { Subject } from 'rxjs';

import {
  inMilliseconds,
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
  private firstRunAt: number | undefined;
  /** When it began to run last. Its ticks are due in whole steps from then on. */
  private ranFrom = 0;
  /** As the pace said at the last start. */
  private withMilliseconds = false;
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

  /** The exact milliseconds it has counted, for a view that writes them with each frame. */
  public elapsed(): number {
    return this.running() ? Date.now() - this.startedAt : this.held;
  }

  /** When it was first started since its last reset, in milliseconds since 1970. */
  public beganAt(): number | undefined {
    return this.firstRunAt;
  }

  /** Counts on from the time it shows, or from the given one. */
  public start(from: ClockTime = this.now()): void {
    this.set(from);
    this.run();
  }

  /**
   * Stops, to resume from the exact time. Where that is not the time it shows, a
   * last tick does so: with each stop where milliseconds count, else only when a
   * second has passed whose tick had not come yet. The scale, a machine and the
   * user can stop the same brew: the first one counts.
   */
  public pause(): void {
    if (!this.running()) {
      return;
    }
    this.stop();
    if (this.withMilliseconds || wholeSeconds(this.held) !== this.seconds()) {
      this.tick();
    }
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
    this.firstRunAt = undefined;
    this.started.set(false);
    this.set({ seconds: 0, milliseconds: 0 });
  }

  /** Sets the time to go on from: at once while it runs, after a pause once it resumes. */
  public set(time: ClockTime): void {
    this.show(time);
    this.held = inMilliseconds(time);
    this.startedAt = Date.now() - this.held;
  }

  /**
   * Shows a stored or imported time, which only a new start counts on from,
   * as the two timers of the form do. A time to go on from is given with set().
   */
  public show(time: ClockTime): void {
    this.shownMilliseconds = time.milliseconds;
    this.shownSeconds.set(time.seconds);
  }

  /**
   * Shows the time of a shot that was brewed before, and beganAt() is that of then. One that
   * `canGoOn` stands as in its pause: resume() goes on from there. From any other only a new start
   * counts on, see show().
   */
  public load(
    time: ClockTime,
    { beganAt, canGoOn }: { readonly beganAt?: number; canGoOn: boolean },
  ): void {
    this.reset();
    this.firstRunAt = beganAt;
    if (canGoOn) {
      this.started.set(true);
      this.set(time);
    } else {
      this.show(time);
    }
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
    const { tickMs, withMilliseconds } = this.pace();
    this.withMilliseconds = withMilliseconds;
    this.firstRunAt ??= Date.now();
    this.started.set(true);
    this.running.set(true);
    this.ranFrom = Date.now();
    this.scheduleTick(tickMs);
  }

  private stop(): void {
    if (!this.running()) {
      return;
    }
    this.held = this.elapsed();
    clearTimeout(this.nextTick);
    this.running.set(false);
  }

  /**
   * Takes back the tick still due, so a clock that starts anew never ticks
   * twice. The next one comes in time however late this one is, or a brew would
   * fall behind its true time a little more with each tick.
   */
  private scheduleTick(tickMs: number): void {
    clearTimeout(this.nextTick);
    const late = (Date.now() - this.ranFrom) % tickMs;
    this.nextTick = setTimeout(() => {
      // The next one first: who listens to a tick can stop the clock in it.
      this.scheduleTick(tickMs);
      this.tick();
    }, tickMs - late);
  }

  private tick(): void {
    // Below zero for a moment when the device sets its clock back.
    const elapsed = this.elapsed();
    this.show({
      seconds: wholeSeconds(elapsed),
      milliseconds: this.withMilliseconds
        ? new Date(elapsed).getUTCMilliseconds()
        : this.shownMilliseconds,
    });
    this.ticked.next(this.now());
  }
}

function wholeSeconds(milliseconds: number): number {
  return Math.trunc(milliseconds / 1000);
}
