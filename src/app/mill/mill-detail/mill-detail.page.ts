import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
} from '@angular/core';

import {
  IonBackButton,
  IonButton,
  IonContent,
  IonHeader,
  IonIcon,
  IonModalToken,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  closeOutline,
  ellipsisHorizontal,
  pencilOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../../components/header/header.component';
import MILL_TRACKING from '../../../data/tracking/millTracking';
import { IMill } from '../../../interfaces/mill/iMill';
import { DeepReadonly } from '../../../stores/core/read-only';
import { MillStore } from '../../../stores/mills/mill.store';
import { EquipmentDetailPage } from '../../equipment/equipment-detail-page';
import {
  MillFormComponent,
  MillFormFocus,
} from '../mill-form/mill-form.component';
import { MillMenu } from '../mill-menu';
import { MillDetailComponent } from './mill-detail.component';

/**
 * The grinder detail as a page of its own: on a phone a page in the
 * stack of the profile tab, over a brew a modal. The head has the name, Edit
 * and "…"; Back, or × in a modal. Once the grinder is gone, it closes.
 */
@Component({
  selector: 'app-mill-detail-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    HeaderComponent,
    MillDetailComponent,
    IonBackButton,
    IonButton,
    IonContent,
    IonHeader,
    IonIcon,
  ],
  template: `
    <ion-header>
      <app-header class="bq-head-symbols" singleLine title="">
        @if (inModal) {
          <ion-button
            header-slot="start"
            [attr.aria-label]="'CLOSE' | translate"
            (click)="leave()"
          >
            <ion-icon
              slot="icon-only"
              name="close-outline"
              aria-hidden="true"
            />
          </ion-button>
        } @else {
          <ion-back-button
            header-slot="start"
            icon="beanconqueror-chevron-back"
            [attr.aria-label]="'BACK' | translate"
            defaultHref="/home/profile/mills"
          />
        }
        @if (mill(); as shown) {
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
      @if (mill(); as shown) {
        <app-mill-detail
          [mill]="shown"
          [heading]="shown.name"
          (edit)="edit($event)"
        />
      }
    </ion-content>
  `,
})
export class MillDetailPage extends EquipmentDetailPage<DeepReadonly<IMill>> {
  private readonly modalController = inject(ModalController);
  private readonly menu = inject(MillMenu);
  private readonly modal = inject(IonModalToken, { optional: true });

  public static readonly COMPONENT_ID = 'mill-detail';

  /** The grinder shown; a page takes it from its route. */
  public readonly uuid = input<string | undefined>(undefined);

  protected readonly entries = inject(MillStore).entries;
  protected readonly listRoute = '/home/profile/mills';
  protected override readonly tracking = MILL_TRACKING;
  protected readonly inModal = !!this.modal;
  protected readonly mill = this.entry;

  public constructor() {
    super();
    addIcons({ closeOutline, ellipsisHorizontal, pencilOutline });
  }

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
    return this.menu.run(mill, role, gone, (target) => {
      // A page of the main grinder, unless it is the one shown.
      if (!this.modal && target !== mill.config.uuid) {
        void this.navController.navigateForward([this.listRoute, target]);
      }
    });
  }

  protected override async leave(): Promise<void> {
    if (this.modal) {
      await this.modal.dismiss(undefined, 'closed');
    } else {
      await super.leave();
    }
  }
}

export default MillDetailPage;
