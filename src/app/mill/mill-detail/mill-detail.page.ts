import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
} from '@angular/core';

import {
  IonContent,
  IonHeader,
  IonModalToken,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { DetailBarComponent } from '../../../components/ui/detail/detail-bar.component';
import MILL_TRACKING from '../../../data/tracking/millTracking';
import { IMill } from '../../../interfaces/mill/iMill';
import { DeepReadonly } from '../../../stores/core/read-only';
import {
  GrinderAction,
  isGrinderAction,
} from '../../../stores/mills/grinder-view-rules';
import { MillStore } from '../../../stores/mills/mill.store';
import { EquipmentDetailPage } from '../../equipment/equipment-detail-page';
import { GrinderWay } from '../mill-connection/grinder-way';
import {
  MillFormComponent,
  MillFormFocus,
} from '../mill-form/mill-form.component';
import { MILLS_PATH } from '../mill-link';
import { MillMenu } from '../mill-menu';
import { MillDetailComponent } from './mill-detail.component';

/**
 * The grinder detail as a page of its own: on a phone a page in the
 * stack of the profile tab, over a brew a modal, both with the bar of the
 * details; Back closes the modal. Once the grinder is gone, it closes.
 */
@Component({
  selector: 'app-mill-detail-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    DetailBarComponent,
    MillDetailComponent,
    IonContent,
    IonHeader,
  ],
  template: `
    <ion-header>
      @if (mill(); as shown) {
        <app-detail-bar
          [title]="'BREW_DATA_MILL' | translate"
          [name]="shown.name"
          [menuOpen]="menuOpen()"
          editLabel="EDIT_MILL"
          (back)="leave()"
          (edit)="edit()"
          (more)="more()"
        />
      }
    </ion-header>
    <ion-content>
      @if (mill(); as shown) {
        <app-mill-detail
          [mill]="shown"
          (edit)="edit($event)"
          (grinder)="toGrinder(shown, $event)"
          (changeBurrs)="menu.changeBurrs(shown)"
        />
      }
    </ion-content>
  `,
})
export class MillDetailPage extends EquipmentDetailPage<DeepReadonly<IMill>> {
  private readonly modalController = inject(ModalController);
  protected readonly menu = inject(MillMenu);
  private readonly way = inject(GrinderWay);
  // Not `modal`: Ionic reserves that name on a component shown in a modal.
  private readonly hostModal = inject(IonModalToken, { optional: true });

  public static readonly COMPONENT_ID = 'mill-detail';

  /** The grinder shown; a page takes it from its route. */
  public readonly uuid = input<string | undefined>(undefined);

  protected readonly entries = inject(MillStore).entries;
  protected readonly listRoute = MILLS_PATH;
  protected override readonly tracking = MILL_TRACKING;
  protected readonly mill = this.entry;

  protected override shownUuid(): string | undefined {
    return this.uuid() ?? super.shownUuid();
  }

  protected async edit(focus?: MillFormFocus): Promise<void> {
    const mill = this.mill();
    if (mill) {
      await MillFormComponent.open(
        this.modalController,
        focus ? { mill, focus } : { mill },
      );
    }
  }

  protected pick(mill: DeepReadonly<IMill>): Promise<string | undefined> {
    return this.menu.pick(mill, true);
  }

  protected run(
    mill: DeepReadonly<IMill>,
    role: string | undefined,
    gone: () => void,
  ): Promise<void> {
    if (isGrinderAction(role)) {
      return this.toGrinder(mill, role);
    }
    return this.menu.run(mill, role, gone, (target) => {
      // A page of the main grinder, unless it is the one shown.
      if (!this.hostModal && target !== mill.config.uuid) {
        void this.navController.navigateForward([this.listRoute, target]);
      }
    });
  }

  protected toGrinder(
    mill: DeepReadonly<IMill>,
    action: GrinderAction,
  ): Promise<void> {
    return this.way.go(mill.config.uuid, action, {
      from: 'mill',
      pageOverBrew: this.hostModal
        ? () => import('../mill-connection/grinder.page')
        : undefined,
    });
  }

  protected override async leave(): Promise<void> {
    if (this.hostModal) {
      await this.hostModal.dismiss(undefined, 'closed');
    } else {
      await super.leave();
    }
  }
}

export default MillDetailPage;
