import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { IonContent, IonHeader, ModalController } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { DetailBarComponent } from '../../../components/ui/detail/detail-bar.component';
import { IVessel } from '../../../interfaces/vessel/iVessel';
import { DeepReadonly } from '../../../stores/core/read-only';
import { VesselStore } from '../../../stores/vessels/vessel.store';
import { EquipmentDetailPage } from '../../equipment/equipment-detail-page';
import { VesselFormComponent } from '../vessel-form/vessel-form.component';
import { VesselMenu, VESSELS_ROUTE } from '../vessel-menu';
import { VesselWording } from '../vessel-wording';
import { VesselDetailComponent } from './vessel-detail.component';

/**
 * The vessel detail as a page in the stack of the profile tab, with the bar
 * of the details: Back, the kind, Edit and "…"; the name below. Once the
 * vessel is gone, it closes.
 */
@Component({
  selector: 'app-vessel-detail-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    DetailBarComponent,
    VesselDetailComponent,
    IonContent,
    IonHeader,
  ],
  template: `
    <ion-header>
      @if (vessel(); as shown) {
        <app-detail-bar
          [title]="'BREW_DATA_VESSEL' | translate"
          [name]="words.title(shown)"
          [menuOpen]="menuOpen()"
          editLabel="VESSEL.FORM_EDIT"
          (back)="leave()"
          (edit)="edit()"
          (more)="more()"
        />
      }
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
  protected readonly words = inject(VesselWording);

  protected readonly entries = inject(VesselStore).entries;
  protected readonly listRoute = VESSELS_ROUTE;
  protected readonly vessel = this.entry;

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
