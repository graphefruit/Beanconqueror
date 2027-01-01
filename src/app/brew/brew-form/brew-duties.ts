import { inject, Injectable } from '@angular/core';

import { IonModalToken } from '@ionic/angular';

import { isUnderWay } from '../../../stores/brews/field-use-rules';
import { injectScreenOn } from '../screen-on';
import { BREW_FORM_MODE } from './brew-form-mode';
import { BREW_SESSION } from './brew-form-session';
import { BrewFormSources } from './brew-form-sources';
import { BrewLeaving } from './brew-leaving';
import { BrewPlace } from './brew-place';
import { DoubleTap } from './double-tap';
import { injectResetMessage } from './reset-message';
import { injectStockWarning } from './stock-warning';
import { injectWebhookAccess } from './webhook-access';
import { injectWebhookLesson } from './webhook-lesson';

/**
 * What belongs to the page of a brew and not to its form: the draft that is kept, the questions
 * on leaving, the place, the screen, which stays on in a brew and by the settings all the time,
 * the double tap, the access to the webhook and its lesson, the message of a shot that was thrown
 * away, and the word that a bag is not enough.
 */
@Injectable()
export class BrewDuties {
  private readonly modal = inject(IonModalToken, { optional: true });
  private readonly mode = inject(BREW_FORM_MODE);
  private readonly place = inject(BrewPlace);
  private readonly leaving = inject(BrewLeaving);
  private readonly doubleTap = new DoubleTap();

  constructor() {
    const { settings } = inject(BrewFormSources);
    const { state } = inject(BREW_SESSION);
    injectScreenOn(() => settings().wake_lock || isUnderWay(state()));
    injectWebhookAccess();
    injectWebhookLesson();
    injectResetMessage();
    injectStockWarning();
  }

  /** The page is open and its brew is there. */
  public begin(): void {
    if (this.mode.session.stored) {
      return;
    }
    this.leaving.begin();
    this.doubleTap.begin();
    // Not before: the phone may ask the user whether the app is to know it.
    this.modal?.addEventListener(
      'ionModalDidPresent',
      () => void this.place.find(),
      { once: true },
    );
  }

  /** ✕, back and Escape. */
  public leave(): void {
    void this.leaving.leave();
  }
}
