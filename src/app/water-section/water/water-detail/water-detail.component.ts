import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import {
  IonButton,
  IonCard,
  IonCheckbox,
  IonCol,
  IonContent,
  IonFooter,
  IonHeader,
  IonItem,
  IonLabel,
  IonRow,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderDismissButtonComponent } from '../../../../components/header/header-dismiss-button.component';
import { HeaderComponent } from '../../../../components/header/header.component';
import WATER_TRACKING from '../../../../data/tracking/waterTracking';
import { IWater } from '../../../../interfaces/water/iWater';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { tdsUnit } from '../../../../stores/waters/water-rules';

@Component({
  selector: 'app-water-detail',
  templateUrl: './water-detail.component.html',
  styleUrls: ['./water-detail.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    HeaderComponent,
    HeaderDismissButtonComponent,
    IonHeader,
    IonButton,
    IonContent,
    IonCard,
    IonItem,
    IonLabel,
    IonCheckbox,
    IonFooter,
    IonRow,
    IonCol,
  ],
})
export class WaterDetailComponent {
  private readonly modalController = inject(ModalController);
  private readonly uiAnalytics = inject(UIAnalytics);

  public static readonly COMPONENT_ID: string = 'water-detail';
  public readonly water = input.required<DeepReadonly<IWater>>();
  protected readonly tdsUnit = computed(() => tdsUnit(this.water()));

  public ionViewWillEnter(): void {
    this.uiAnalytics.trackEvent(
      WATER_TRACKING.TITLE,
      WATER_TRACKING.ACTIONS.DETAIL,
    );
  }

  public dismiss(): void {
    void this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      WaterDetailComponent.COMPONENT_ID,
    );
  }
}
