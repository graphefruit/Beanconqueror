import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { IonContent, IonHeader, ModalController } from '@ionic/angular';

import { DetailBarComponent } from '../../../../components/ui/detail/detail-bar.component';
import ROASTING_MACHINE_TRACKING from '../../../../data/tracking/roastingMachineTracking';
import { ROASTING_MACHINE_ACTION } from '../../../../enums/roasting-machine/roastingMachineAction';
import { IRoastingMachine } from '../../../../interfaces/roasting-machine/iRoastingMachine';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { RoastingMachineStore } from '../../../../stores/roasting-machines/roasting-machine.store';
import { EquipmentDetailPage } from '../../../equipment/equipment-detail-page';
import { RoastingMachineFormComponent } from '../roasting-machine-form/roasting-machine-form.component';
import { RoastingMachineMenu } from '../roasting-machine-menu';
import { RoastingMachineWording } from '../roasting-machine-wording';
import { RoastingMachineDetailComponent } from './roasting-machine-detail.component';

type Machine = DeepReadonly<IRoastingMachine>;

/** The route of the list of the roasting machines in the profile. */
export const ROASTING_MACHINES_ROUTE = '/home/profile/roasting-machines';

/**
 * The detail of a roasting machine as a page in the stack of the profile
 * tab, with the bar of the details: Back, "Roasting machine", Edit and "…".
 * Once the machine is gone, it closes.
 */
@Component({
  selector: 'app-roasting-machine-detail-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    DetailBarComponent,
    RoastingMachineDetailComponent,
    IonContent,
    IonHeader,
  ],
  template: `
    <ion-header>
      @if (machine(); as shown) {
        <app-detail-bar
          [title]="words.t('ROASTING_SECTION.BEAN.ROASTER_MACHINE')"
          [name]="words.name(shown)"
          [menuOpen]="menuOpen()"
          editLabel="ROASTING_MACHINE_EDIT_SAY"
          (back)="leave()"
          (edit)="edit()"
          (more)="more()"
        />
      }
    </ion-header>
    <ion-content>
      @if (machine(); as shown) {
        <app-roasting-machine-detail
          [machine]="shown"
          (unarchive)="unarchive(shown)"
          (allRoasts)="allRoasts(shown)"
        />
      }
    </ion-content>
  `,
})
export class RoastingMachineDetailPage extends EquipmentDetailPage<Machine> {
  private readonly modalController = inject(ModalController);
  private readonly menu = inject(RoastingMachineMenu);
  protected readonly words = inject(RoastingMachineWording);

  protected readonly entries = inject(RoastingMachineStore).entries;
  protected readonly listRoute = ROASTING_MACHINES_ROUTE;
  protected override readonly tracking = ROASTING_MACHINE_TRACKING;
  protected readonly machine = this.entry;

  protected async edit(): Promise<void> {
    const machine = this.machine();
    if (machine) {
      await RoastingMachineFormComponent.open(this.modalController, {
        machine,
      });
    }
  }

  protected pick(machine: Machine): Promise<string | undefined> {
    return this.menu.pick(machine, true);
  }

  protected run(
    machine: Machine,
    role: string | undefined,
    gone: () => void,
  ): Promise<void> {
    return this.menu.run(machine, role, gone);
  }

  /** "All roasts": the next page in the stack. */
  protected async allRoasts(machine: Machine): Promise<void> {
    await this.navController.navigateForward([
      ROASTING_MACHINES_ROUTE,
      machine.config.uuid,
      'roasts',
    ]);
  }

  /** Taken out of the archive, the machine stays in sight. */
  protected unarchive(machine: Machine): Promise<void> {
    return this.menu.run(
      machine,
      ROASTING_MACHINE_ACTION.UNARCHIVE,
      () => undefined,
    );
  }
}

export default RoastingMachineDetailPage;
