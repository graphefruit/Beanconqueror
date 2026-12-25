import { inject, Injectable } from '@angular/core';

import { IonModalToken } from '@ionic/angular';

import { BrewPlace } from './brew-place';

/**
 * What belongs to the page of a brew and not to its form: the draft that is kept, the questions
 * on leaving, the place, the screen that stays on and the double tap.
 */
@Injectable()
export class BrewDuties {
  private readonly modal = inject(IonModalToken, { optional: true });
  private readonly place = inject(BrewPlace);

  /** The page is open and its brew is there. */
  public begin(): void {
    this.place.find();
  }

  /** ✕, back and Escape. */
  public leave(): void {
    void this.close();
  }

  public async close(): Promise<void> {
    await this.modal?.dismiss({ dismissed: true });
  }
}
