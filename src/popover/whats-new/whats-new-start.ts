import { inject, Service } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { UILog } from '../../services/uiLog';
import { UISettingsStorage } from '../../services/uiSettingsStorage';
import { UiVersionStorage } from '../../services/uiVersionStorage';
import { SettingsStore } from '../../stores/settings/settings.store';
import { whatsNewAtStart } from '../../stores/settings/whats-new-rules';
import { WhatsNewNews } from './whats-new-news';
import {
  WHATS_NEW_MODAL_ID,
  WhatsNewPopoverComponent,
} from './whats-new-popover.component';

/** "What's new" at the start: once after an update, never on a new installation. */
@Service()
export class WhatsNewStart {
  private readonly whatsNews = inject(WhatsNewNews);
  private readonly modalController = inject(ModalController);
  private readonly settingsStore = inject(SettingsStore);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly uiVersionStorage = inject(UiVersionStorage);
  private readonly uiLog = inject(UILog);

  /**
   * `newInstall`: the welcome was shown at this start. `backedUp`: the data
   * was backed up before the data updates of this start. Never rejects: the
   * start goes on without it.
   */
  public async show(newInstall: boolean, backedUp: boolean): Promise<void> {
    try {
      const plan = whatsNewAtStart({
        released: this.whatsNews.released(),
        app: await this.whatsNews.appVersion(),
        stored: this.uiSettingsStorage.getSettings().user.whats_new_seen,
        displayed: this.uiVersionStorage.getVersion().alreadyDisplayedVersions,
        newInstall,
      });
      if (plan.show.length > 0) {
        const modal = await this.modalController.create({
          component: WhatsNewPopoverComponent,
          id: WHATS_NEW_MODAL_ID,
          componentProps: {
            versions: plan.show,
            after: plan.after,
            backedUp,
          },
        });
        await modal.present();
        await modal.onWillDismiss();
      }
      const seen = plan.store;
      if (seen !== undefined) {
        const saved = await this.settingsStore.update((settings) => {
          settings.user = { ...settings.user, whats_new_seen: seen };
        });
        if (!saved) {
          // Shown once more at the next start; nothing else is lost.
          this.uiLog.error(`What's new - ${seen} not stored as seen`);
        }
      }
    } catch (ex) {
      this.uiLog.error("What's new - not shown", ex);
    }
  }
}
