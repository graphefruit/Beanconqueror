import { Injectable, signal } from '@angular/core';

/** Stores the brew of the form, by hand or by itself. */
@Injectable()
export class BrewFormSave {
  /** From the tap on until it failed: the form is neither used nor closed meanwhile. */
  public readonly isSaving = signal(false).asReadonly();

  /** Resolves to false where the brew could not be stored, so its form stays. */
  public save(): Promise<boolean> {
    // The form stores nothing yet.
    return Promise.resolve(false);
  }
}
