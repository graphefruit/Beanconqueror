import { inject, Injectable } from '@angular/core';

import { IonModalToken } from '@ionic/angular';

import { BrewEntryState } from './brew-entry-state';
import { BrewPlace } from './brew-place';
import { KeptDraft } from './kept-draft';

/**
 * What belongs to the page of a brew and not to its form: the draft that is kept, the questions
 * on leaving, the place, the screen that stays on and the double tap.
 */
@Injectable()
export class BrewDuties {
  private readonly modal = inject(IonModalToken, { optional: true });
  private readonly place = inject(BrewPlace);
  private readonly brew = inject(BrewEntryState);
  private readonly draft = inject(KeptDraft);

  /** The page is open and its brew is there. */
  public begin(): void {
    this.place.find();
  }

  /** ✕, back and Escape. */
  public leave(): void {
    void this.close();
  }

  /**
   * For a sheet that leads to a page with a route, which would open below the form: `open` shows
   * it once the form has closed, whose brew waits for the next "+". False where the form stays.
   * Not to be offered while a brew is under way.
   */
  public async leaveFor(open: () => unknown): Promise<boolean> {
    if (this.brew.isBegun()) {
      this.draft.keep(this.brew.kept(Math.floor(Date.now() / 1000)));
    }
    await this.close();
    open();
    return true;
  }

  public async close(): Promise<void> {
    await this.modal?.dismiss({ dismissed: true });
  }
}
