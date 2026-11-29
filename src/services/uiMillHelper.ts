import { inject, Service } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { MillAddComponent } from '../app/mill/mill-add/mill-add.component';
import { MillDetailComponent } from '../app/mill/mill-detail/mill-detail.component';
import { MillEditComponent } from '../app/mill/mill-edit/mill-edit.component';
import MILL_TRACKING from '../data/tracking/millTracking';
import { IMill } from '../interfaces/mill/iMill';
import { DeepReadonly } from '../stores/core/read-only';
import { UIAnalytics } from './uiAnalytics';

/**
 * Handles every helping functionalities
 */

@Service()
export class UIMillHelper {
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly modalController = inject(ModalController);

  public async addMill(_hideToastMessage: boolean = false) {
    const modal = await this.modalController.create({
      component: MillAddComponent,
      cssClass: 'popover-actions',
      id: MillAddComponent.COMPONENT_ID,
      componentProps: { hide_toast_message: _hideToastMessage },
      breakpoints: [0, 0.35, 0.5, 0.75, 1],
      initialBreakpoint: 0.5,
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  public async editMill(_mill: DeepReadonly<IMill>) {
    const editModal = await this.modalController.create({
      component: MillEditComponent,
      componentProps: { mill: _mill },
      id: MillEditComponent.COMPONENT_ID,
    });
    await editModal.present();
    await editModal.onWillDismiss();
  }

  public async detailMill(_mill: DeepReadonly<IMill>) {
    const modal = await this.modalController.create({
      component: MillDetailComponent,
      id: MillDetailComponent.COMPONENT_ID,
      componentProps: { mill: _mill },
    });
    await modal.present();
    await modal.onWillDismiss();
  }
}
