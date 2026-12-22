import { inject, Service, WritableSignal } from '@angular/core';

import { UIAlert } from '../../services/uiAlert';
import { UILog } from '../../services/uiLog';
import { BrewFollowUps, SavedBrew, SaveWay } from './brew-follow-ups';

/** What the runner needs of a form to save its brew. */
export interface BrewFormSave {
  readonly way: Exclude<SaveWay, 'quickRepeat'>;
  /** From the save on, until it failed: the brew is neither saved twice nor given up. */
  readonly saving: WritableSignal<boolean>;
  /** Resolves undefined when the brew was not stored, which the user knows then. */
  readonly store: () => Promise<SavedBrew | undefined>;
  readonly close: () => void;
}

/** Saves the brew of a form, a new or an edited one. */
@Service()
export class BrewSaveRunner {
  private readonly followUps = inject(BrewFollowUps);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiLog = inject(UILog);

  /**
   * Saves the brew of a form. The form stays open with what was entered until
   * the brew is stored, and then closes whatever follows.
   */
  public async saveForm(form: BrewFormSave): Promise<void> {
    if (form.saving()) {
      return;
    }
    form.saving.set(true);
    let saved: SavedBrew | undefined;
    try {
      saved = await form.store();
    } catch (error) {
      this.uiLog.error('Brew - could not be saved', error);
      // Before the message, which would wait behind the spinner.
      await this.uiAlert.hideLoadingSpinner();
      await this.uiAlert.showMessageWithDetails('BREW_NOT_SAVED', error);
    } finally {
      form.saving.set(saved !== undefined);
    }
    if (!saved) {
      return;
    }
    try {
      await this.followUps.run(saved, form.way);
    } finally {
      form.close();
    }
  }
}
