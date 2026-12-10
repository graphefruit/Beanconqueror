import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import {
  IonBackButton,
  IonButton,
  IonContent,
  IonHeader,
  IonIcon,
  ModalController,
  NavController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { ellipsisHorizontal, pencilOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../../components/header/header.component';
import { VESSEL_ACTION } from '../../../enums/vessel/vesselActions';
import { VesselStore } from '../../../stores/vessels/vessel.store';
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
export class VesselDetailPage {
  private readonly vesselStore = inject(VesselStore);
  private readonly modalController = inject(ModalController);
  private readonly menu = inject(VesselMenu);
  private readonly navController = inject(NavController);
  private readonly uuid =
    inject(ActivatedRoute).snapshot.paramMap.get('uuid') ?? undefined;

  protected readonly menuOpen = signal(false);
  protected readonly vessel = computed(() =>
    this.vesselStore.entries().find((entry) => entry.config.uuid === this.uuid),
  );
  private shown = false;

  public constructor() {
    addIcons({ ellipsisHorizontal, pencilOutline });
    // Deleted, here or on another device: nothing is left to show.
    effect(() => {
      if (this.vessel()) {
        this.shown = true;
      } else if (this.shown) {
        void this.leave();
      }
    });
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

  protected async more(): Promise<void> {
    const vessel = this.vessel();
    if (!vessel) {
      return;
    }
    this.menuOpen.set(true);
    const role = await this.menu.pick(vessel, true);
    this.menuOpen.set(false);
    if (role === (VESSEL_ACTION.EDIT as string)) {
      await this.edit();
      return;
    }
    await this.menu.run(vessel, role, () => void this.leave());
  }

  protected async leave(): Promise<void> {
    await this.navController.navigateBack('/home/profile/vessels');
  }
}

export default VesselDetailPage;
