import { inject, Service } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { BeanFormComponent } from '../app/beans/bean-form/bean-form.component';
import { openFormModal } from '../app/equipment/equipment-form';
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
}
