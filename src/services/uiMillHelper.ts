import { inject, Injector, Service } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { GrinderWay } from '../app/mill/mill-connection/grinder-way';
import {
  MillFormComponent,
  MillFormFocus,
} from '../app/mill/mill-form/mill-form.component';
import { IMill } from '../interfaces/mill/iMill';
import { DeepReadonly } from '../stores/core/read-only';
import { hasGrinderModel } from '../stores/mills/grinder-view-rules';
import { MillStore } from '../stores/mills/mill.store';
import { ScreenLoader } from './screenLoader/screen-loader.service';

/**
 * Handles every helping functionalities
 */

@Service()
export class UIMillHelper {
  private readonly modalController = inject(ModalController);
  private readonly screens = inject(ScreenLoader);
  // This one is there from the start of the app, what follows is not needed by then.
  private readonly injector = inject(Injector);

  /**
   * The form of a new grinder. The wizard for its Bluetooth grinder follows where its
   * model is one, but not in the first set-up (`_hideToastMessage`), which goes on itself.
   */
  public async addMill(_hideToastMessage = false): Promise<void> {
    const uuid = await MillFormComponent.open(this.modalController, {
      hideToastMessage: _hideToastMessage,
    });
    if (!uuid || _hideToastMessage) {
      return;
    }
    const added = this.injector
      .get(MillStore)
      .entries()
      .find((mill) => mill.config.uuid === uuid);
    if (added && hasGrinderModel(added)) {
      await this.injector.get(GrinderWay).openWizard(uuid, true);
    }
  }

  /** Opens the form, with focus on `focus` if given. */
  public async editMill(
    _mill: DeepReadonly<IMill>,
    focus?: MillFormFocus,
  ): Promise<void> {
    await MillFormComponent.open(
      this.modalController,
      focus ? { mill: _mill, focus } : { mill: _mill },
    );
  }

  /** The grinder detail over a brew; the grinder page opens it as a page. */
  public async detailMill(_mill: DeepReadonly<IMill>) {
    // Loaded here: through the brew helper the detail leads back to the
    // grinder chooser of the brew form, a cycle a static import would close
    // at start and leave the brew form without its entity picker.
    const loaded = await this.screens.load(
      () => import('../app/mill/mill-detail/mill-detail.page'),
    );
    if (!loaded) {
      return;
    }
    const { MillDetailPage } = loaded;
    const modal = await this.modalController.create({
      component: MillDetailPage,
      id: MillDetailPage.COMPONENT_ID,
      componentProps: { uuid: _mill.config.uuid },
      // The dialog is named after the grinder, as its title.
      htmlAttributes: { 'aria-label': _mill.name },
    });
    await modal.present();
    await modal.onWillDismiss();
  }
}
