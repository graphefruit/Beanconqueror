import { inject, Service } from '@angular/core';

import { UIAlert } from './uiAlert';
import { UIToast } from './uiToast';

/** Shows a message by how much it matters: a toast goes by itself, a dialog has to be closed. */
@Service()
export class UINotice {
  private readonly alert = inject(UIAlert);
  private readonly toast = inject(UIToast);

  /** @param key of its text */
  public show(key: string, tone: 'toast' | 'dialog'): void {
    if (tone === 'dialog') {
      void this.alert.showMessage(key, undefined, undefined, true);
    } else {
      void this.toast.showInfoToast(key);
    }
  }
}
