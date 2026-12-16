import {
  ChangeDetectionStrategy,
  Component,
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

import { GreenBean } from '../../../../classes/green-bean/green-bean';
import { storedOrReported } from '../../../../classes/storedOrReported';
import { BeanSortInformationComponent } from '../../../../components/beans/bean-sort-information/bean-sort-information.component';
import { GreenBeanGeneralInformationComponent } from '../../../../components/beans/green-bean-general-information/green-bean-general-information.component';
import { HeaderDismissButtonComponent } from '../../../../components/header/header-dismiss-button.component';
import { HeaderComponent } from '../../../../components/header/header.component';
import GREEN_BEAN_TRACKING from '../../../../data/tracking/greenBeanTracking';
import { DisableDoubleClickDirective } from '../../../../directive/disable-double-click.directive';
import { TabPanelDirective } from '../../../../directive/tab-panel.directive';
import { IBeanInformation } from '../../../../interfaces/bean/iBeanInformation';
import { IGreenBean } from '../../../../interfaces/green-bean/iGreenBean';
import { RequiredFields } from '../../../../services/a11y/required-fields.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UIImage } from '../../../../services/uiImage';
import { UIToast } from '../../../../services/uiToast';
import { hasBeanName } from '../../../../stores/beans/bean-form-rules';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { GreenBeanCommands } from '../../../../stores/green-beans/green-bean-commands';
import { repeatedGreenBean } from '../../../../stores/green-beans/green-bean-rules';

@Component({
  selector: 'green-bean-add',
  templateUrl: './green-bean-add.component.html',
  styleUrls: ['./green-bean-add.component.scss'],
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
export class GreenBeanAddComponent {
  private readonly requiredFields = inject(RequiredFields);
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly modalController = inject(ModalController);
  private readonly greenBeanCommands = inject(GreenBeanCommands);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly uiToast = inject(UIToast);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiImage = inject(UIImage);
  private readonly uiAnalytics = inject(UIAnalytics);

  public static readonly COMPONENT_ID = 'green-bean-add';
  public readonly data = new GreenBean();
  /** The green bean to repeat; it stays as it is. */
  public readonly green_bean_template = input<DeepReadonly<IGreenBean>>();

  /**
   * The tabs start from the green bean once it is filled in from the
   * template; they do not follow later changes made from here.
   */
  public readonly loaded = signal(false);
  public readonly segment = signal('general');

  public async ionViewWillEnter() {
    this.uiAnalytics.trackEvent(
      GREEN_BEAN_TRACKING.TITLE,
      GREEN_BEAN_TRACKING.ACTIONS.ADD,
    );
    const template = this.green_bean_template();
    if (template) {
      await this.loadTemplate(template);
    }

    // Add one empty bean information, rest is being updated on start
    if (this.data.bean_information.length <= 0) {
      this.data.bean_information.push({ percentage: 100 } as IBeanInformation);
    }
    this.loaded.set(true);
  }

  public async addBean() {
    if (!hasBeanName(this.data)) {
      await this.requiredFields.report(this.host, () =>
        this.segment.set('general'),
      );
      return;
    }
    if (
      !(await storedOrReported(this.uiAlert, () =>
        this.greenBeanCommands.add(this.data),
      ))
    ) {
      return;
    }
    void this.uiToast.showInfoToast('TOAST_GREEN_BEAN_ADDED_SUCCESSFULLY');
    this.uiAnalytics.trackEvent(
      GREEN_BEAN_TRACKING.TITLE,
      GREEN_BEAN_TRACKING.ACTIONS.ADD_FINISH,
    );
    this.dismiss();
  }

  public dismiss(): void {
    // Also after saving: a stored entry keeps the files it refers to.
    void this.uiImage.deleteAddedPhotos(this.data);
    void this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      GreenBeanAddComponent.COMPONENT_ID,
    );
  }

  private async loadTemplate(template: DeepReadonly<IGreenBean>) {
    Object.assign(this.data, repeatedGreenBean(template));
    const copyAttachments: string[] = [];
    for (const attachment of template.attachments) {
      try {
        copyAttachments.push(
          await this.uiFileHelper.duplicateInternalFile(attachment),
        );
      } catch {
        // A photo that cannot be copied is left out of the new green bean.
      }
    }
    this.data.attachments = copyAttachments;
  }
}
