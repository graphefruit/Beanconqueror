import { DestroyRef, inject, Service, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { Platform } from '@ionic/angular';

/**
 * Now, for what depends on the day ("Today", "Yesterday" and their heads):
 * read again when the app comes back to the foreground and at each midnight
 * while it runs, so a `computed()` never keeps a day that has passed.
 */
@Service()
export class DayClock {
  private readonly current = signal(Date.now());
  private midnight: ReturnType<typeof setTimeout> | undefined;

  /** Now in milliseconds, as of the last refresh. */
  public readonly now = this.current.asReadonly();

  public constructor() {
    inject(Platform)
      .resume.pipe(takeUntilDestroyed())
      .subscribe(() => this.refresh());
    inject(DestroyRef).onDestroy(() => clearTimeout(this.midnight));
    this.atNextMidnight();
  }

  public refresh(): void {
    this.current.set(Date.now());
    this.atNextMidnight();
  }

  private atNextMidnight(): void {
    clearTimeout(this.midnight);
    const next = new Date(Date.now());
    next.setHours(24, 0, 0, 0);
    // A moment after midnight, so the new day has begun when it is read.
    this.midnight = setTimeout(
      () => this.refresh(),
      next.getTime() - Date.now() + 50,
    );
  }
}
