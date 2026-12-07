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

import { HeaderComponent } from '../../../../components/header/header.component';
import WATER_TRACKING from '../../../../data/tracking/waterTracking';
import { WATER_ACTION } from '../../../../enums/water/waterActions';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { WaterField } from '../../../../stores/waters/water-card-rules';
import { WaterStore } from '../../../../stores/waters/water.store';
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
        <app-water-detail
          [water]="shown"
          [heading]="shown.name"
          (edit)="edit($event)"
        />
      }
    </ion-content>
  `,
})
export class WaterDetailPage {
  private readonly waterStore = inject(WaterStore);
  private readonly modalController = inject(ModalController);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly menu = inject(WaterMenu);
  private readonly navController = inject(NavController);
  private readonly uuid =
    inject(ActivatedRoute).snapshot.paramMap.get('uuid') ?? undefined;

  protected readonly menuOpen = signal(false);
  protected readonly water = computed(() =>
    this.waterStore.entries().find((entry) => entry.config.uuid === this.uuid),
  );
  private shown = false;

  public constructor() {
    addIcons({ ellipsisHorizontal, pencilOutline });
    // Deleted, here or on another device: nothing is left to show.
    effect(() => {
      if (this.water()) {
        this.shown = true;
      } else if (this.shown) {
        void this.leave();
      }
    });
  }

  public ionViewWillEnter(): void {
    this.uiAnalytics.trackEvent(
      WATER_TRACKING.TITLE,
      WATER_TRACKING.ACTIONS.DETAIL,
    );
  }

  protected async edit(focus?: WaterField): Promise<void> {
    const water = this.water();
    if (water) {
      await WaterFormComponent.open(
        this.modalController,
        focus ? { water, focus } : { water },
      );
    }
  }

  protected async more(): Promise<void> {
    const water = this.water();
    if (!water) {
      return;
    }
    this.menuOpen.set(true);
    const role = await this.menu.pick(water, true);
    this.menuOpen.set(false);
    if (role === (WATER_ACTION.EDIT as string)) {
      await this.edit();
      return;
    }
    await this.menu.run(water, role, () => void this.leave());
  }

  protected async leave(): Promise<void> {
    await this.navController.navigateBack('/home/profile/water');
  }
}

export default WaterDetailPage;
