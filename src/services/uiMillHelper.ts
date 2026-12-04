import { inject, Service } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { MillDetailPage } from '../app/mill/mill-detail/mill-detail.page';
import {
  MillFormComponent,
  MillFormFocus,
} from '../app/mill/mill-form/mill-form.component';
import { IMill } from '../interfaces/mill/iMill';
import { DeepReadonly } from '../stores/core/read-only';

/**
 * Handles every helping functionalities
 */

@Service()
export class UIMillHelper {
  private readonly modalController = inject(ModalController);

  public addMill(_hideToastMessage = false): Promise<void> {
    return MillFormComponent.open(this.modalController, {
      hideToastMessage: _hideToastMessage,
    });
  }

  /** Opens the form, with focus on `focus` if given (K10 §7). */
  public editMill(
    _mill: DeepReadonly<IMill>,
    focus?: MillFormFocus,
  ): Promise<void> {
    return MillFormComponent.open(
      this.modalController,
      focus ? { mill: _mill, focus } : { mill: _mill },
    );
  }

  /** The grinder detail over a brew; the grinder page opens it as a page. */
  public async detailMill(_mill: DeepReadonly<IMill>) {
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
