import { Injectable, signal } from '@angular/core';

/** Counts down to the brew that saves itself, some seconds after its shot. */
@Injectable()
export class AutomaticSave {
  /** Undefined while nothing is counted. */
  public readonly secondsLeft = signal<number | undefined>(
    undefined,
  ).asReadonly();

  /** "Not yet", and whatever somebody does with the form. */
  public stop(): void {
    // Nothing is counted yet.
  }
}
