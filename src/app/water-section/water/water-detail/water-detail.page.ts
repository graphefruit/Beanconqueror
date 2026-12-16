import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import {
  IonBackButton,
  IonButton,
  IonContent,
  IonHeader,
  IonIcon,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { ellipsisHorizontal, pencilOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../../../components/header/header.component';
import WATER_TRACKING from '../../../../data/tracking/waterTracking';
import { IWater } from '../../../../interfaces/water/iWater';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { WaterStore } from '../../../../stores/waters/water.store';
import { EquipmentDetailPage } from '../../../equipment/equipment-detail-page';
import { WaterFormComponent } from '../water-form/water-form.component';
import { WaterMenu } from '../water-menu';
import { WaterDetailComponent } from './water-detail.component';

/**
 * The water detail as a page in the stack of the profile tab. The head has
 * Back, Edit and "…"; the name is the title below. Once the water is gone,
 * it closes.
 */
@Component({
  selector: 'app-water-detail-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    HeaderComponent,
    WaterDetailComponent,
    IonBackButton,
    IonButton,
    IonContent,
    IonHeader,
    IonIcon,
  ],
  template: `
    <ion-header>
      <app-header class="bq-head-symbols" singleLine title="">
        <ion-back-button
          header-slot="start"
          icon="beanconqueror-chevron-back"
          [attr.aria-label]="'BACK' | translate"
          defaultHref="/home/profile/water"
        />
        @if (water(); as shown) {
          <ng-container ngProjectAs="[header-slot=end]">
            <ion-button
              class="edit"
              [attr.aria-label]="'EDIT' | translate"
              (click)="edit()"
            >
              <ion-icon
                slot="icon-only"
                name="pencil-outline"
                aria-hidden="true"
              />
            </ion-button>
            <ion-button
              aria-haspopup="dialog"
              [attr.aria-expanded]="menuOpen()"
              [attr.aria-label]="
                'A11Y.OPTIONS_FOR' | translate: { name: shown.name }
              "
              (click)="more()"
            >
              <ion-icon
                slot="icon-only"
                name="ellipsis-horizontal"
                aria-hidden="true"
              />
            </ion-button>
          </ng-container>
        }
      </app-header>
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

  public constructor() {
    super();
    addIcons({ ellipsisHorizontal, pencilOutline });
  }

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
