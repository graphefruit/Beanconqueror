import { inject, Service } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { MillDetailComponent } from '../app/mill/mill-detail/mill-detail.component';
import { MillFormComponent } from '../app/mill/mill-form/mill-form.component';
import { IMill } from '../interfaces/mill/iMill';
import { DeepReadonly } from '../stores/core/read-only';

/**
 * Handles every helping functionalities
 */

@Service()
export class UIMillHelper {
  private readonly modalController = inject(ModalController);

  public addMill(_hideToastMessage = false): Promise<void> {
    return this.openForm({ hideToastMessage: _hideToastMessage });
  }

  public editMill(_mill: DeepReadonly<IMill>): Promise<void> {
    return this.openForm({ mill: _mill });
  }

  /** The grinder form as a full screen modal; it guards its own closing. */
  private async openForm(props: Record<string, unknown>): Promise<void> {
    const modal = await this.modalController.create({
      component: MillFormComponent,
      id: MillFormComponent.COMPONENT_ID,
      componentProps: props,
    });
    await modal.present();
    await modal.onWillDismiss();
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
