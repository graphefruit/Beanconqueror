import { computed, DestroyRef, inject, Service, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { Platform } from '@ionic/angular';

const MINUTE = 60_000;

/**
 * The current time for everything that depends on it, as a signal:
 * `computed()` caches a `Date.now()` read inside it, so ages and "today"
 * would stay old after the app comes back from the background.
 */
@Service()
export class AppClock {
  private readonly time = signal(Date.now());
  private minuteTimer: ReturnType<typeof setInterval> | undefined;

  /** Milliseconds since 1970, taken once a minute while the app is in the foreground and when it resumes. */
  public readonly now = this.time.asReadonly();
  /**
   * The start of the current day: it changes once a day, so what counts in
   * days is not worked out anew each minute.
   */
  public readonly today = computed(() =>
    new Date(this.time()).setHours(0, 0, 0, 0),
  );

  constructor() {
    const platform = inject(Platform);
    platform.pause.pipe(takeUntilDestroyed()).subscribe(() => this.stop());
    platform.resume.pipe(takeUntilDestroyed()).subscribe(() => {
      this.tick();
      this.start();
    });
    inject(DestroyRef).onDestroy(() => this.stop());
    this.start();
  }

  /** Takes the time anew, as when a page is entered. */
  public tick(): void {
    this.time.set(Date.now());
  }

  /** Takes the time anew and returns it. */
  public take(): number {
    this.tick();
    return this.time();
  }

  private start(): void {
    this.stop();
    this.minuteTimer = setInterval(() => this.tick(), MINUTE);
  }

  private stop(): void {
    clearInterval(this.minuteTimer);
    this.minuteTimer = undefined;
  }
}
