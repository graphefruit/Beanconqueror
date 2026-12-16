import { inject, Service } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { BeanFormComponent } from '../app/beans/bean-form/bean-form.component';
import { openFormModal } from '../app/equipment/equipment-form';
import { GreenBeanDetailComponent } from '../app/roasting-section/green-beans/green-bean-detail/green-bean-detail.component';
import { IGreenBean } from '../interfaces/green-bean/iGreenBean';
import { DeepReadonly } from '../stores/core/read-only';
import { UIAnalytics } from './uiAnalytics';

/**
 * Handles every helping functionalities
 */

@Service()
export class UIGreenBeanHelper {
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly modalController = inject(ModalController);

  public async addGreenBean() {
    await openFormModal(this.modalController, BeanFormComponent, {
      kind: 'green',
    });
  }

  public async repeatGreenBean(_greenBean: DeepReadonly<IGreenBean>) {
    await openFormModal(this.modalController, BeanFormComponent, {
      kind: 'green',
      greenTemplate: _greenBean,
    });
  }

  public async editGreenBean(_greenBean: DeepReadonly<IGreenBean>) {
    await openFormModal(this.modalController, BeanFormComponent, {
      kind: 'green',
      greenBean: _greenBean,
    });
  }

  public async detailGreenBean(_greenBean: DeepReadonly<IGreenBean>) {
    const modal = await this.modalController.create({
      component: GreenBeanDetailComponent,
      id: GreenBeanDetailComponent.COMPONENT_ID,
      componentProps: { greenBean: _greenBean },
    });
    await modal.present();
    await modal.onWillDismiss();
  }
}
