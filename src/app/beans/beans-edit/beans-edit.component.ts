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

import { storedOrReported } from '../../../classes/storedOrReported';
import { BeanFreezeInformationComponent } from '../../../components/beans/bean-freeze-information/bean-freeze-information.component';
import { BeanGeneralInformationComponent } from '../../../components/beans/bean-general-information/bean-general-information.component';
import { BeanRoastInformationComponent } from '../../../components/beans/bean-roast-information/bean-roast-information.component';
import { BeanSortInformationComponent } from '../../../components/beans/bean-sort-information/bean-sort-information.component';
import { HeaderDismissButtonComponent } from '../../../components/header/header-dismiss-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import BEAN_TRACKING from '../../../data/tracking/beanTracking';
import { TabPanelDirective } from '../../../directive/tab-panel.directive';
import { IBean } from '../../../interfaces/bean/iBean';
import { RequiredFields } from '../../../services/a11y/required-fields.service';
import { injectDiscardGuard } from '../../../services/discardGuard/discard-guard';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIImage } from '../../../services/uiImage';
import { UIToast } from '../../../services/uiToast';
import { BeanCommands } from '../../../stores/beans/bean-commands';
import { hasBeanName } from '../../../stores/beans/bean-form-rules';
import { toLegacyBean } from '../../../stores/beans/bean.store';
import { DeepReadonly } from '../../../stores/core/read-only';
import { SettingsStore } from '../../../stores/settings/settings.store';

@Component({
  selector: 'beans-edit',
  templateUrl: './beans-edit.component.html',
  styleUrls: ['./beans-edit.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TabPanelDirective,
    FormsModule,
    BeanRoastInformationComponent,
    BeanGeneralInformationComponent,
    BeanFreezeInformationComponent,
    BeanSortInformationComponent,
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
export class BeansEditComponent {
  private readonly requiredFields = inject(RequiredFields);
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly modalController = inject(ModalController);
  private readonly beanCommands = inject(BeanCommands);
  private readonly uiImage = inject(UIImage);
  private readonly uiToast = inject(UIToast);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiAlert = inject(UIAlert);

  public static readonly COMPONENT_ID: string = 'bean-edit';
  /** The bean to edit; legacy callers hand in a `Bean`. */
  public readonly bean = input.required<DeepReadonly<IBean>>();

  /**
   * The draft the tabs change in place: a deep copy of the bean, so a
   * cancelled form leaves the stored bean as it is. Built once, together
   * with the text the discard question compares it with.
   */
  private readonly opened = computed(() => {
    const draft = toLegacyBean(this.bean());
    return { draft, print: JSON.stringify(draft) };
  });
  public readonly data = computed(() => this.opened().draft);

  private readonly settings = inject(SettingsStore).settings;
  public readonly showRoast = computed(
    () => this.data().bean_roast_information?.bean_uuid !== '',
  );
  public readonly showFrozen = computed(
    () => this.settings().freeze_coffee_beans,
  );
  public readonly showSorts = computed(
    () => this.settings().bean_manage_parameters.bean_information === true,
  );
  public readonly segment = signal('general');

  private readonly discardGuard = injectDiscardGuard({
    question: 'PAGE_BEANS_DISCARD_CONFIRM',
    changed: () => JSON.stringify(this.data()) !== this.opened().print,
    close: () => this.dismiss(),
    discarded: () => this.uiImage.deleteAddedPhotos(this.data()),
  });

  public ionViewWillEnter(): void {
    this.uiAnalytics.trackEvent(
      BEAN_TRACKING.TITLE,
      BEAN_TRACKING.ACTIONS.EDIT,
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
        this.beanCommands.saveEdit(data.config.uuid, data),
      ))
    ) {
      return;
    }
    await this.uiImage.deleteRemovedPhotos(data);

    void this.uiToast.showInfoToast('TOAST_BEAN_EDITED_SUCCESSFULLY');
    this.uiAnalytics.trackEvent(
      BEAN_TRACKING.TITLE,
      BEAN_TRACKING.ACTIONS.EDIT_FINISH,
    );
    this.uiAnalytics.trackEvent(
      BEAN_TRACKING.TITLE,
      BEAN_TRACKING.ACTIONS.EDIT_ROASTER + '_' + data.roaster,
      data.name,
    );
    this.dismiss();
  }

  public confirmDismiss(): Promise<void> {
    return this.discardGuard.confirmDismiss();
  }

  public dismiss(): void {
    void this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      BeansEditComponent.COMPONENT_ID,
    );
  }
}
