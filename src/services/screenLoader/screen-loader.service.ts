import { inject, Injector, Service } from '@angular/core';

import { UIAlert } from '../uiAlert';
import { UILog } from '../uiLog';

/**
 * Loads the code of a screen that the start bundle leaves out, for the
 * helpers that open it.
 */
@Service()
export class ScreenLoader {
  private readonly injector = inject(Injector);

  /**
   * The module `load` imports; undefined when it could not be loaded, once
   * the user was told, so the tap does not end in nothing.
   */
  public async load<T>(load: () => Promise<T>): Promise<T | undefined> {
    try {
      return await load();
    } catch (ex) {
      // Taken only when a load fails: the helpers that open screens are
      // created at start and need neither otherwise.
      this.injector.get(UILog).error('Screen could not be loaded', ex);
      await this.injector
        .get(UIAlert)
        .showMessageWithDetails('ERROR_OCCURED', ex);
      return undefined;
    }
  }
}
