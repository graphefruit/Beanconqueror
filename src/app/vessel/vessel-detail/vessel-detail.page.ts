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

import { HeaderComponent } from '../../../components/header/header.component';
import { IVessel } from '../../../interfaces/vessel/iVessel';
import { DeepReadonly } from '../../../stores/core/read-only';
import { VesselStore } from '../../../stores/vessels/vessel.store';
import { EquipmentDetailPage } from '../../equipment/equipment-detail-page';
import { VesselFormComponent } from '../vessel-form/vessel-form.component';
import { VesselMenu, VESSELS_ROUTE } from '../vessel-menu';
import { VesselDetailComponent } from './vessel-detail.component';

/**
 * The vessel detail as a page in the stack of the profile tab. The head has
 * Back, Edit and "…"; the name is the title below. Once the vessel is gone,
 * it closes.
 */
@Component({
  selector: 'app-vessel-detail-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    HeaderComponent,
    VesselDetailComponent,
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
          defaultHref="/home/profile/vessels"
        />
        @if (vessel(); as shown) {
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
      @if (vessel(); as shown) {
        <app-vessel-detail [vessel]="shown" />
      }
    </ion-content>
  `,
})
export class VesselDetailPage extends EquipmentDetailPage<
  DeepReadonly<IVessel>
> {
  private readonly modalController = inject(ModalController);
  private readonly menu = inject(VesselMenu);

  protected readonly entries = inject(VesselStore).entries;
  protected readonly listRoute = VESSELS_ROUTE;
  protected readonly vessel = this.entry;

  public constructor() {
    super();
    addIcons({ ellipsisHorizontal, pencilOutline });
  }

  protected async edit(): Promise<void> {
    const vessel = this.vessel();
    const done = vessel
      ? await VesselFormComponent.open(this.modalController, { vessel })
      : undefined;
    // "Choose" of "Already in the list": the detail of that vessel.
    if (done?.picked) {
      await this.navController.navigateForward([VESSELS_ROUTE, done.uuid]);
    }
  }

  protected pick(vessel: DeepReadonly<IVessel>): Promise<string | undefined> {
    return this.menu.pick(vessel, true);
  }

  protected run(
    vessel: DeepReadonly<IVessel>,
    role: string | undefined,
    gone: () => void,
  ): Promise<void> {
    return this.menu.run(vessel, role, gone);
  }
}

export default VesselDetailPage;
