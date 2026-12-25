import { Service } from '@angular/core';

import type { KeptEntry } from '../../../stores/brews/brew-entry-open-rules';

/** The brew that somebody has begun and put aside; "+" goes on with it. There is one at most. */
@Service()
export class KeptDraft {
  private kept: KeptEntry | undefined;

  public get(): KeptEntry | undefined {
    return this.kept;
  }

  public keep(kept: KeptEntry): void {
    this.kept = kept;
  }

  public drop(): void {
    this.kept = undefined;
  }
}
