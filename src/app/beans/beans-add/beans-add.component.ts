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
import moment from 'moment';

import { Bean } from '../../../classes/bean/bean';
import { GreenBean } from '../../../classes/green-bean/green-bean';
import { storedOrReported } from '../../../classes/storedOrReported';
import { BeanFreezeInformationComponent } from '../../../components/beans/bean-freeze-information/bean-freeze-information.component';
import { BeanGeneralInformationComponent } from '../../../components/beans/bean-general-information/bean-general-information.component';
import { BeanRoastInformationComponent } from '../../../components/beans/bean-roast-information/bean-roast-information.component';
import { BeanSortInformationComponent } from '../../../components/beans/bean-sort-information/bean-sort-information.component';
import { HeaderDismissButtonComponent } from '../../../components/header/header-dismiss-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import BEAN_TRACKING from '../../../data/tracking/beanTracking';
import TrackContentImpression from '../../../data/tracking/trackContentImpression/trackContentImpression';
import { DisableDoubleClickDirective } from '../../../directive/disable-double-click.directive';
import { TabPanelDirective } from '../../../directive/tab-panel.directive';
import { BEAN_MIX_ENUM } from '../../../enums/beans/mix';
import { IBeanInformation } from '../../../interfaces/bean/iBeanInformation';
import { ServerBean } from '../../../models/bean/serverBean';
import { RequiredFields } from '../../../services/a11y/required-fields.service';
import { injectDiscardGuard } from '../../../services/discardGuard/discard-guard';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBeanHelper } from '../../../services/uiBeanHelper';
import { UIFileHelper } from '../../../services/uiFileHelper';
import { UIHelper } from '../../../services/uiHelper';
import { UIImage } from '../../../services/uiImage';
import { UIToast } from '../../../services/uiToast';
import { BeanCommands } from '../../../stores/beans/bean-commands';
import {
  hasBeanName,
  hasSortInformation,
} from '../../../stores/beans/bean-form-rules';
import { SettingsCommands } from '../../../stores/settings/settings-commands';
import { SettingsStore } from '../../../stores/settings/settings.store';

@Component({
  selector: 'beans-add',
  templateUrl: './beans-add.component.html',
  styleUrls: ['./beans-add.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TabPanelDirective,
    FormsModule,
    BeanRoastInformationComponent,
    BeanGeneralInformationComponent,
    BeanFreezeInformationComponent,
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
export class BeansAddComponent {
  private readonly requiredFields = inject(RequiredFields);
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly modalController = inject(ModalController);
  private readonly beanCommands = inject(BeanCommands);
  private readonly uiHelper = inject(UIHelper);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly uiToast = inject(UIToast);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiImage = inject(UIImage);
  private readonly uiBeanHelper = inject(UIBeanHelper);
  private readonly settingsStore = inject(SettingsStore);
  private readonly settingsCommands = inject(SettingsCommands);

  public static readonly COMPONENT_ID = 'bean-add';
  public readonly data: Bean = new Bean();
  /** A bean to repeat, or one read from a code, a share or a photo. */
  public readonly bean_template = input<Bean>();
  /** The photos of the template are its own and are not copied. */
  public readonly reuse_attachments = input(false);
  /** Passed with a scanned code; its photos are not taken over yet. */
  public readonly server_bean = input<ServerBean>();
  public readonly user_shared_bean = input<Bean>();
  public readonly hide_toast_message = input(false);
  /** The green bean the new bean was roasted from. */
  public readonly greenBean = input<GreenBean>();

  /**
   * The tabs start from the bean once it is filled in from the template or
   * the green bean; they do not follow later changes made from here.
   */
  public readonly loaded = signal(false);
  private readonly settings = this.settingsStore.settings;
  public readonly showRoast = computed(
    () => this.loaded() && this.data.bean_roast_information?.bean_uuid !== '',
  );
  public readonly showFrozen = computed(
    () => this.settings().freeze_coffee_beans,
  );
  public readonly showSorts = computed(
    () => this.settings().bean_manage_parameters.bean_information === true,
  );
  public readonly segment = signal('general');

  private initialBeanData = '';
  private readonly discardGuard = injectDiscardGuard({
    question: 'PAGE_BEANS_DISCARD_CONFIRM',
    changed: () => JSON.stringify(this.data) !== this.initialBeanData,
    close: () => this.dismiss(),
    discarded: () => this.uiImage.deleteAddedPhotos(this.data),
  });

  private async checkIfInformationAreSetButNotDisplayed() {
    try {
      if (
        this.data.bean_information.length > 0 &&
        this.settings().bean_manage_parameters.bean_information === false &&
        hasSortInformation(this.data.bean_information[0])
      ) {
        //Woopsi doopsi, user hasn't enabled the bean_information, lets display him a popover
        //#623
        const choice = await this.uiAlert.showConfirm(
          'BEAN_POPUP_YOU_DONT_SEE_EVERYTHING_DESCRIPTION',
          'INFORMATION',
          true,
        );
        if (choice !== 'YES') {
          return;
        }
        await this.settingsCommands.change({
          bean_manage_parameters: { bean_information: true },
        });
      }
    } catch {
      // Only a hint; the bean can be added without it.
    }
  }

  public async ionViewWillEnter() {
    this.uiAnalytics.trackEvent(BEAN_TRACKING.TITLE, BEAN_TRACKING.ACTIONS.ADD);

    const template = this.bean_template();
    if (template) {
      await this.__loadBean(template);
    }

    // Add one empty bean information, rest is being updated on start
    if (this.data.bean_information.length <= 0) {
      const beanInformation: IBeanInformation = {} as IBeanInformation;
      this.data.bean_information.push(beanInformation);
    }

    this.loadGreenBeanInformation();
    this.initialBeanData = JSON.stringify(this.data);
    this.loaded.set(true);
    if (template) {
      await this.checkIfInformationAreSetButNotDisplayed();
    }
  }

  public async addBean() {
    if (hasBeanName(this.data)) {
      await this.__addBean();
    } else {
      await this.requiredFields.report(this.host, () =>
        this.segment.set('general'),
      );
    }
  }

  private loadGreenBeanInformation() {
    const greenBean = this.greenBean();
    if (greenBean) {
      this.data.bean_roast_information.bean_uuid = greenBean.config.uuid;
      // The form edits the sorts in place; the green bean keeps its own.
      this.data.bean_information = this.uiHelper.cloneData(
        greenBean.bean_information,
      );

      this.data.name = greenBean.name;
      this.data.cupping_points = greenBean.cupping_points;
      this.data.ean_article_number = greenBean.ean_article_number;
      this.data.url = greenBean.url;
      this.data.decaffeinated = greenBean.decaffeinated;
      this.data.aromatics = greenBean.aromatics;
      this.data.note = greenBean.note;
      this.data.beanMix = 'SINGLE_ORIGIN' as BEAN_MIX_ENUM;
      this.data.roastingDate = moment().format();
    }
  }

  public confirmDismiss(): Promise<void> {
    return this.discardGuard.confirmDismiss();
  }

  public async __addBean() {
    if (
      !(await storedOrReported(this.uiAlert, () =>
        this.beanCommands.add(this.data),
      ))
    ) {
      return;
    }

    const eventsToTrack = [];
    const impressionsToTrack = [];

    if (this.data.roaster) {
      eventsToTrack.push({
        category: BEAN_TRACKING.TITLE,
        action: BEAN_TRACKING.ACTIONS.ADD_FINISH,
        name: this.data.name + '_' + this.data.roaster,
      });
    } else {
      eventsToTrack.push({
        category: BEAN_TRACKING.TITLE,
        action: BEAN_TRACKING.ACTIONS.ADD_FINISH,
        name: this.data.name + '_-',
      });
    }

    eventsToTrack.push({
      category: BEAN_TRACKING.TITLE,
      action:
        BEAN_TRACKING.ACTIONS.ADD_ROASTER + '_' + (this.data.roaster || '-'),
      name: this.data.name,
    });

    if (this.data.roaster) {
      impressionsToTrack.push({
        contentName: TrackContentImpression.STATISTICS_ROASTER_NAME,
        contentPiece: this.data.roaster,
      });
      impressionsToTrack.push({
        contentName: TrackContentImpression.STATISTICS_BEAN_ROASTER_NAME,
        contentPiece: this.data.roaster + ' | ' + this.data.name,
      });
    } else {
      impressionsToTrack.push({
        contentName: TrackContentImpression.STATISTICS_BEAN_ROASTER_NAME,
        contentPiece: ' - | ' + this.data.name,
      });
    }

    void this.uiAnalytics.trackBulkEvents(eventsToTrack);
    void this.uiAnalytics.trackBulkContentImpressions(impressionsToTrack);

    this.uiBeanHelper.logUsedBeanParameters();
    this.dismiss('saved');
    if (!this.hide_toast_message()) {
      void this.uiToast.showInfoToast('TOAST_BEAN_ADDED_SUCCESSFULLY');
    }
  }

  public dismiss(role?: string): void {
    void this.modalController.dismiss(
      {
        dismissed: true,
      },
      role,
      BeansAddComponent.COMPONENT_ID,
    );
  }

  private async __loadBean(_bean: Bean) {
    this.data.name = _bean.name;
    this.data.roastingDate = _bean.roastingDate;
    this.data.note = _bean.note;
    this.data.roaster = _bean.roaster;
    this.data.roast = _bean.roast;
    this.data.beanMix = _bean.beanMix;

    this.data.roast_custom = _bean.roast_custom;
    this.data.aromatics = _bean.aromatics;
    this.data.weight = _bean.weight;
    this.data.finished = false;
    this.data.cost = _bean.cost;

    this.data.bean_roasting_type = _bean.bean_roasting_type;
    this.data.decaffeinated = _bean.decaffeinated;
    this.data.url = _bean.url;
    this.data.ean_article_number = _bean.ean_article_number;
    this.data.co2e_kg = _bean.co2e_kg;

    this.data.bean_information = this.uiHelper.cloneData(
      _bean.bean_information,
    );
    this.data.cupping_points = _bean.cupping_points;
    this.data.roast_range = _bean.roast_range;

    if (!this.user_shared_bean() && !this.reuse_attachments()) {
      const copyAttachments = [];
      for (const attachment of _bean.attachments) {
        try {
          const newPath: string =
            await this.uiFileHelper.duplicateInternalFile(attachment);
          copyAttachments.push(newPath);
        } catch {
          // A photo that cannot be copied is left out of the new bean.
        }
      }
      this.data.attachments = copyAttachments;
    } else {
      // For user_shared_bean: attachments already downloaded, no duplication needed.
      // For reuse_attachments (AI import): photos are already in place, reuse them directly.
      this.data.attachments = _bean.attachments;
    }

    if (_bean.cupped_flavor) {
      this.data.cupped_flavor = _bean.cupped_flavor;
    }
    if (_bean.cupping) {
      this.data.cupping = _bean.cupping;
    }

    this.data.qr_code = _bean.qr_code;
  }
}
