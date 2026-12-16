import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonButton,
  IonCol,
  IonContent,
  IonFooter,
  IonHeader,
  IonLabel,
  IonRow,
  IonSegment,
  IonSegmentButton,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { storedOrReported } from '../../../../classes/storedOrReported';
import { BeanSortInformationComponent } from '../../../../components/beans/bean-sort-information/bean-sort-information.component';
import { GreenBeanGeneralInformationComponent } from '../../../../components/beans/green-bean-general-information/green-bean-general-information.component';
import { HeaderDismissButtonComponent } from '../../../../components/header/header-dismiss-button.component';
import { HeaderComponent } from '../../../../components/header/header.component';
import GREEN_BEAN_TRACKING from '../../../../data/tracking/greenBeanTracking';
import { DisableDoubleClickDirective } from '../../../../directive/disable-double-click.directive';
import { TabPanelDirective } from '../../../../directive/tab-panel.directive';
import { IGreenBean } from '../../../../interfaces/green-bean/iGreenBean';
import { RequiredFields } from '../../../../services/a11y/required-fields.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIImage } from '../../../../services/uiImage';
import { UIToast } from '../../../../services/uiToast';
import { hasBeanName } from '../../../../stores/beans/bean-form-rules';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { GreenBeanCommands } from '../../../../stores/green-beans/green-bean-commands';
import { toLegacyGreenBean } from '../../../../stores/green-beans/green-bean.store';

@Component({
  selector: 'green-bean-edit',
  templateUrl: './green-bean-edit.component.html',
  styleUrls: ['./green-bean-edit.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TabPanelDirective,
    FormsModule,
    GreenBeanGeneralInformationComponent,
    BeanSortInformationComponent,
    DisableDoubleClickDirective,
    TranslatePipe,
    HeaderComponent,
    HeaderDismissButtonComponent,
    IonHeader,
    IonButton,
    IonContent,
    IonSegment,
    IonSegmentButton,
    IonLabel,
    IonFooter,
    IonRow,
    IonCol,
  ],
})
export class GreenBeanEditComponent {
  private readonly requiredFields = inject(RequiredFields);
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly modalController = inject(ModalController);
  private readonly greenBeanCommands = inject(GreenBeanCommands);
  private readonly uiImage = inject(UIImage);
  private readonly uiToast = inject(UIToast);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiAnalytics = inject(UIAnalytics);

  public static readonly COMPONENT_ID = 'green-bean-edit';

  /** The green bean to edit, as stored. */
  public readonly greenBean = input.required<DeepReadonly<IGreenBean>>();
  /**
   * The draft the tabs change in place: a deep copy of the green bean, so a
   * cancelled form leaves the stored one as it is.
   */
  public readonly data = computed(() => toLegacyGreenBean(this.greenBean()));
  public readonly segment = signal('general');

  public ionViewWillEnter(): void {
    this.uiAnalytics.trackEvent(
      GREEN_BEAN_TRACKING.TITLE,
      GREEN_BEAN_TRACKING.ACTIONS.EDIT,
    );
  }

  public async editBean() {
    const data = this.data();
    if (!hasBeanName(data)) {
      await this.requiredFields.report(this.host, () =>
        this.segment.set('general'),
      );
      return;
    }
    if (
      !(await storedOrReported(this.uiAlert, () =>
        this.greenBeanCommands.edit(data.config.uuid, data),
      ))
    ) {
      return;
    }
    await this.uiImage.deleteRemovedPhotos(data);
    void this.uiToast.showInfoToast('TOAST_GREEN_BEAN_EDITED_SUCCESSFULLY');
    this.uiAnalytics.trackEvent(
      GREEN_BEAN_TRACKING.TITLE,
      GREEN_BEAN_TRACKING.ACTIONS.EDIT_FINISH,
    );
    this.dismiss();
  }

  public dismiss(): void {
    // Also after saving: a stored entry keeps the files it refers to.
    void this.uiImage.deleteAddedPhotos(this.data());
    void this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      GreenBeanEditComponent.COMPONENT_ID,
    );
  }
}
