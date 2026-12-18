import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { IonContent, IonHeader, ModalController } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { DetailBarComponent } from '../../../../components/ui/detail/detail-bar.component';
import WATER_TRACKING from '../../../../data/tracking/waterTracking';
import { IWater } from '../../../../interfaces/water/iWater';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { WaterStore } from '../../../../stores/waters/water.store';
import { EquipmentDetailPage } from '../../../equipment/equipment-detail-page';
import { WaterFormComponent } from '../water-form/water-form.component';
import { WaterMenu } from '../water-menu';
import { WaterDetailComponent } from './water-detail.component';

/**
 * The water detail as a page in the stack of the profile tab, with the bar
 * of the details: Back, the kind, Edit and "…"; the name below. Once the
 * water is gone, it closes.
 */
@Component({
  selector: 'app-water-detail-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    DetailBarComponent,
    WaterDetailComponent,
    IonContent,
    IonHeader,
  ],
  template: `
    <ion-header>
      @if (water(); as shown) {
        <app-detail-bar
          [title]="'BREW_DATA_WATER' | translate"
          [name]="shown.name"
          [menuOpen]="menuOpen()"
          editLabel="WATER_FORM_EDIT"
          (back)="leave()"
          (edit)="edit()"
          (more)="more()"
        />
      }
    </ion-header>
    <ion-content>
      @if (water(); as shown) {
        <app-water-detail [water]="shown" [heading]="shown.name" />
      }
    </ion-content>
  `,
})
export class WaterDetailPage extends EquipmentDetailPage<DeepReadonly<IWater>> {
  private readonly modalController = inject(ModalController);
  private readonly menu = inject(WaterMenu);

  protected readonly entries = inject(WaterStore).entries;
  protected readonly listRoute = '/home/profile/water';
  protected override readonly tracking = WATER_TRACKING;
  protected readonly water = this.entry;

  protected async edit(): Promise<void> {
    const water = this.water();
    if (water) {
      await WaterFormComponent.open(this.modalController, { water });
    }
  }

  protected pick(water: DeepReadonly<IWater>): Promise<string | undefined> {
    return this.menu.pick(water, true);
  }

  protected run(
    water: DeepReadonly<IWater>,
    role: string | undefined,
    gone: () => void,
  ): Promise<void> {
    return this.menu.run(water, role, gone);
  }
}

export default WaterDetailPage;
