import { inject, Service } from '@angular/core';

import { ModalController } from '@ionic/angular';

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
    await this.openForm({});
  }

  public async repeatGreenBean(_greenBean: DeepReadonly<IGreenBean>) {
    await this.openForm({ greenTemplate: _greenBean });
  }

  public async editGreenBean(_greenBean: DeepReadonly<IGreenBean>) {
    await this.openForm({ greenBean: _greenBean });
  }

  private async openForm(props: Record<string, unknown>) {
    // Loaded when first opened, so the start bundle leaves it out.
    const { BeanFormComponent } =
      await import('../app/beans/bean-form/bean-form.component');
    await openFormModal(this.modalController, BeanFormComponent, {
      kind: 'green',
      ...props,
    });
  }
}
