import { inject, Service } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { WaterAddComponent } from '../app/water-section/water/water-add/water-add.component';
import { WaterDetailComponent } from '../app/water-section/water/water-detail/water-detail.component';
import { WaterEditComponent } from '../app/water-section/water/water-edit/water-edit.component';
import { Brew } from '../classes/brew/brew';
import { IWater } from '../interfaces/water/iWater';
import { BrewUsageStore } from '../stores/brews/brew-usage.store';
import { DeepReadonly } from '../stores/core/read-only';
import { UIAnalytics } from './uiAnalytics';

/**
 * Handles every helping functionalities
 */

@Service()
export class UIWaterHelper {
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly modalController = inject(ModalController);
  private readonly brewUsage = inject(BrewUsageStore);

  public async addWater() {
    const modal = await this.modalController.create({
      component: WaterAddComponent,
      id: WaterAddComponent.COMPONENT_ID,
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  public async editWater(_water: DeepReadonly<IWater>) {
    const modal = await this.modalController.create({
      component: WaterEditComponent,
      id: WaterEditComponent.COMPONENT_ID,
      componentProps: { water: _water },
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  public async detailWater(_water: DeepReadonly<IWater>) {
    const modal = await this.modalController.create({
      component: WaterDetailComponent,
      id: WaterDetailComponent.COMPONENT_ID,
      componentProps: { water: _water },
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  public getAllBrewsForThisWater(_uuid: string): Array<Brew> {
    return this.brewUsage.brewsOf('water', _uuid);
  }
}
