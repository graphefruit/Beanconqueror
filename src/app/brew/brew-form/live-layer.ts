import { inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { BREW_SESSION } from './brew-form-session';

/** The live view over the form: whether it is open, and what lies below it then. */
@Injectable()
export class LiveLayer {
  private readonly opened = signal(false);

  public readonly isOpen = this.opened.asReadonly();
  /**
   * Nobody sees the form below it, so nothing is drawn there: what is measured comes into it as
   * the live view closes.
   */
  public readonly covers = this.opened.asReadonly();

  constructor() {
    inject(BREW_SESSION)
      .events$.pipe(takeUntilDestroyed())
      .subscribe(({ kind }) => {
        if (kind === 'stopped' || kind === 'reset') {
          this.close();
        }
      });
  }

  public open(): void {
    this.opened.set(true);
  }

  public close(): void {
    this.opened.set(false);
  }
}
