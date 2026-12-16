import { inject, Service } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { IBean } from '../../../interfaces/bean/iBean';
import { IGreenBean } from '../../../interfaces/green-bean/iGreenBean';
import { DeepReadonly } from '../../../stores/core/read-only';
import { openFormModal } from '../../equipment/equipment-form';
import { RoastFormComponent } from './roast-form.component';

/** Opens the roast mask: to record a roast of a green bean, or to edit one. */
@Service()
export class RoastOpener {
  private readonly modalController = inject(ModalController);

  /**
   * Records a roast of `greenBean`; saving creates the roasted bean.
   * Resolves whether it was saved.
   */
  public async record(greenBean: DeepReadonly<IGreenBean>): Promise<boolean> {
    const { role } = await openFormModal(
      this.modalController,
      RoastFormComponent,
      { greenBeanUuid: greenBean.config.uuid },
    );
    return role === 'saved';
  }

  /**
   * Edits the roast data of `roastedBean`, and of all portions frozen from
   * the same roast. Resolves whether it was saved.
   */
  public async edit(roastedBean: DeepReadonly<IBean>): Promise<boolean> {
    const { role } = await openFormModal(
      this.modalController,
      RoastFormComponent,
      { beanUuid: roastedBean.config.uuid },
    );
    return role === 'saved';
  }
}
