import { inject, Service } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { PreparationSortComponent } from '../../app/preparation/preparation-sort/preparation-sort.component';
import { IPreparationPageSort } from '../../interfaces/preparation/iPreparationPageSort';
import { UIHelper } from '../uiHelper';

@Service()
export class PreparationSortFilterHelperService {
  private readonly modalCtrl = inject(ModalController);
  private readonly uiHelper = inject(UIHelper);

  public async showSort(_sort: IPreparationPageSort) {
    const prepSort: IPreparationPageSort = this.uiHelper.cloneData(_sort);

    const modal = await this.modalCtrl.create({
      component: PreparationSortComponent,
      componentProps: { preparation_sort: prepSort },
      id: PreparationSortComponent.COMPONENT_ID,
      cssClass: 'popover-actions',
      breakpoints: [0, 0.75, 1],
      initialBreakpoint: 1,
    });
    await modal.present();
    const modalData = await modal.onWillDismiss();
    if (modalData?.data?.preparation_sort !== undefined) {
      return modalData.data.preparation_sort as IPreparationPageSort;
    } else {
      return undefined;
    }
  }
}
