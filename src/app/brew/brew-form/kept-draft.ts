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

  /** With the uuid of a brew only if that is the one that waits. */
  public drop(uuid = this.kept?.entry.uuid): void {
    if (this.kept?.entry.uuid === uuid) {
      this.kept = undefined;
    }
  }
}
