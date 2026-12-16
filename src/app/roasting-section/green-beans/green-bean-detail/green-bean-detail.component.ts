import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonButton,
  IonCard,
  IonCheckbox,
  IonCol,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonRow,
  IonSegment,
  IonSegmentButton,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { BeanInformationComponent } from '../../../../components/bean-information/bean-information.component';
import { BeanDetailSortInformationComponent } from '../../../../components/beans/detail/bean-detail-sort-information/bean-detail-sort-information.component';
import { HeaderDismissButtonComponent } from '../../../../components/header/header-dismiss-button.component';
import { HeaderComponent } from '../../../../components/header/header.component';
import GREEN_BEAN_TRACKING from '../../../../data/tracking/greenBeanTracking';
import { TabPanelDirective } from '../../../../directive/tab-panel.directive';
import { IGreenBean } from '../../../../interfaces/green-bean/iGreenBean';
import { FormatDatePipe } from '../../../../pipes/formatDate';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { BeanStore } from '../../../../stores/beans/bean.store';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { roastedFrom } from '../../../../stores/green-beans/green-bean-rules';
import { SettingsStore } from '../../../../stores/settings/settings.store';

type DetailSegment = 'general' | 'sortinformation' | 'linked';

@Component({
  selector: 'app-green-bean-detail',
  templateUrl: './green-bean-detail.component.html',
  styleUrls: ['./green-bean-detail.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TabPanelDirective,
    FormsModule,
    BeanDetailSortInformationComponent,
    BeanInformationComponent,
    TranslatePipe,
    FormatDatePipe,
    HeaderComponent,
    HeaderDismissButtonComponent,
    IonHeader,
    IonButton,
    IonIcon,
    IonContent,
    IonSegment,
    IonSegmentButton,
    IonLabel,
    IonCard,
    IonItem,
    IonCheckbox,
    IonFooter,
    IonRow,
    IonCol,
  ],
})
export class GreenBeanDetailComponent {
  private readonly modalController = inject(ModalController);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly beanStore = inject(BeanStore);
  private readonly settingsStore = inject(SettingsStore);

  public static readonly COMPONENT_ID = 'green-bean-detail';
  public readonly greenBean = input.required<DeepReadonly<IGreenBean>>();

  public readonly segment = signal<DetailSegment>('general');

  protected readonly dateFormat = computed(
    () => this.settingsStore.settings().date_format,
  );
  /** The beans roasted from the green bean, in stored order. */
  protected readonly linkedRoasts = computed(() =>
    roastedFrom(this.beanStore.entries(), this.greenBean().config.uuid),
  );

  public ionViewWillEnter(): void {
    this.uiAnalytics.trackEvent(
      GREEN_BEAN_TRACKING.TITLE,
      GREEN_BEAN_TRACKING.ACTIONS.DETAIL,
    );
  }

  public dismiss(): void {
    void this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      GreenBeanDetailComponent.COMPONENT_ID,
    );
  }
}
