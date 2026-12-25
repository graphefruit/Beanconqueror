import { inject, Injectable } from '@angular/core';

import { IonModalToken } from '@ionic/angular';

import { isUnderWay } from '../../../stores/brews/field-use-rules';
import { injectScreenOn } from '../screen-on';
import { BrewAnew } from './brew-anew';
import { BrewEntryState } from './brew-entry-state';
import { BREW_FORM_MODE } from './brew-form-mode';
import { BREW_SESSION } from './brew-form-session';
import { BrewFormSources } from './brew-form-sources';
import { BrewLeaving } from './brew-leaving';
import { BrewPlace } from './brew-place';
import { DoubleTap } from './double-tap';
import { KeptDraft } from './kept-draft';
import { injectResetMessage } from './reset-message';
import { injectWebhookLesson } from './webhook-lesson';

/**
 * What belongs to the page of a brew and not to its form: the draft that is kept, the questions
 * on leaving, the place, the screen, which stays on in a brew and by the settings all the time,
 * the double tap, the lesson of the webhook, and the message of a shot that was thrown away.
 */
@Injectable()
export class BrewDuties {
  private readonly modal = inject(IonModalToken, { optional: true });
  private readonly mode = inject(BREW_FORM_MODE);
  private readonly brew = inject(BrewEntryState);
  private readonly draft = inject(KeptDraft);
  private readonly place = inject(BrewPlace);
  private readonly leaving = new BrewLeaving();
  private readonly anew = new BrewAnew();
  private readonly doubleTap = new DoubleTap();

  constructor() {
    const { settings } = inject(BrewFormSources);
    const { state } = inject(BREW_SESSION);
    injectScreenOn(() => settings().wake_lock || isUnderWay(state()));
    injectWebhookLesson();
    injectResetMessage();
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

  /**
   * For a sheet that leads to a page with a route, which would open below the form: `open` shows
   * it once the form has closed, whose brew waits for the next "+". False where the form stays.
   * Not to be offered while a brew is under way.
   */
  public leaveFor(open: () => unknown): Promise<boolean> {
    return this.leaving.leaveFor(open);
  }

  /** "Start anew": the brew gives way to a new one, and only a message can bring it back. */
  public beginAnew(): Promise<void> {
    return this.anew.begin();
  }

  /** The brew is stored: its form closes, and no draft of it waits any more. */
  public async close(): Promise<void> {
    this.draft.drop(this.brew.entry().uuid);
    await this.modal?.dismiss({ dismissed: true });
  }
}
