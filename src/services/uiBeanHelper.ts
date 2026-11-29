import { HttpClient } from '@angular/common/http';
import { inject, Injector, Service } from '@angular/core';

import {
  ActionSheetController,
  ModalController,
  Platform,
} from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';

import { BeanArchivePopoverComponent } from '../app/beans/bean-archive-popover/bean-archive-popover.component';
import { BeanInternalShareCodeGeneratorComponent } from '../app/beans/bean-internal-share-code-generator/bean-internal-share-code-generator.component';
import { BeanPopoverFreezeComponent } from '../app/beans/bean-popover-freeze/bean-popover-freeze.component';
import { BeanPopoverListComponent } from '../app/beans/bean-popover-list/bean-popover-list.component';
import { BeanPopoverUnfreezeComponent } from '../app/beans/bean-popover-unfreeze/bean-popover-unfreeze.component';
import { BeansAddComponent } from '../app/beans/beans-add/beans-add.component';
import { BeansDetailComponent } from '../app/beans/beans-detail/beans-detail.component';
import { BeansEditComponent } from '../app/beans/beans-edit/beans-edit.component';
import { BrewCuppingComponent } from '../app/brew/brew-cupping/brew-cupping.component';
import { Bean } from '../classes/bean/bean';
import { Brew } from '../classes/brew/brew';
import { GreenBean } from '../classes/green-bean/green-bean';
import { Config } from '../classes/objectConfig/objectConfig';
import BEAN_TRACKING from '../data/tracking/beanTracking';
import QR_TRACKING from '../data/tracking/qrTracking';
import { BEAN_CODE_ACTION } from '../enums/beans/beanCodeAction';
import { BEAN_ROASTING_TYPE_ENUM } from '../enums/beans/beanRoastingType';
import { BEAN_MIX_ENUM } from '../enums/beans/mix';
import { ROASTS_ENUM } from '../enums/beans/roasts';
import { BeanProto } from '../generated/src/classes/bean/bean';
import { IAttachment } from '../interfaces/server/iAttachment';
import { BeanMapper } from '../mapper/bean/beanMapper';
import { ServerBean } from '../models/bean/serverBean';
import { QrCodeScannerPopoverComponent } from '../popover/qr-code-scanner-popover/qr-code-scanner-popover.component';
import { newFrozenId } from '../stores/beans/bean-form-rules';
import { getUsedBeanWeightPerBean } from './beanUsage/used-bean-weight';
import { UIAlert } from './uiAlert';
import { UIAnalytics } from './uiAnalytics';
import { UIBeanStorage } from './uiBeanStorage';
import { UIBrewStorage } from './uiBrewStorage';
import { UIFileHelper } from './uiFileHelper';
import { UIHelper } from './uiHelper';
import { UILog } from './uiLog';
import { UISettingsStorage } from './uiSettingsStorage';
import { UIToast } from './uiToast';

/**
 * Handles every helping functionalities
 */

@Service()
export class UIBeanHelper {
  private readonly uiBrewStorage = inject(UIBrewStorage);
  private readonly uiBeanStorage = inject(UIBeanStorage);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly modalController = inject(ModalController);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiToast = inject(UIToast);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly uiHelper = inject(UIHelper);
  private readonly actionSheetCtrl = inject(ActionSheetController);
  private readonly translate = inject(TranslateService);
  private readonly uiLog = inject(UILog);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly http = inject(HttpClient);

  private static instance: UIBeanHelper;
  private allStoredBrews: Array<Brew> = [];
  private allStoredBeans: Array<Bean> = [];

  constructor() {
    this.uiBrewStorage.attachOnEvent().subscribe((_val) => {
      // If an brew is deleted, we need to reset our array for the next call.
      this.allStoredBrews = [];
    });

    this.uiBeanStorage.attachOnEvent().subscribe((_val) => {
      // If an brew is deleted, we need to reset our array for the next call.
      this.allStoredBeans = [];
    });

    if (UIBeanHelper.instance === undefined) {
      UIBeanHelper.instance = this;
    }
  }

  public static getInstance(): UIBeanHelper {
    if (UIBeanHelper.instance) {
      return UIBeanHelper.instance;
    }

    return undefined;
  }

  public fieldVisible(_settingsField: boolean, _data?: any) {
    if (_settingsField === true) {
      return true;
    }
    return false;
  }

  private getAllStoredBrews(): Brew[] {
    if (this.allStoredBrews.length <= 0) {
      // Load just if needed, performance reasons
      this.allStoredBrews = this.uiBrewStorage.getAllEntries();
    }
    return this.allStoredBrews;
  }

  public getAllBrewsForThisBean(_uuid: string): Array<Brew> {
    const brewsForBean: Array<Brew> = [];
    const brews: Array<Brew> = this.getAllStoredBrews();
    const beanUUID: string = _uuid;
    for (const brew of brews) {
      if (brew.bean === beanUUID) {
        brewsForBean.push(brew);
      }
    }
    return brewsForBean;
  }

  public getUsedWeightPerBean(): Map<string, number> {
    return getUsedBeanWeightPerBean(this.getAllStoredBrews());
  }

  public getAllRoastedBeansForThisGreenBean(_uuid: string): Array<Bean> {
    if (this.allStoredBeans.length <= 0) {
      // Load just if needed, performance reasons
      this.allStoredBeans = this.uiBeanStorage.getAllEntries();
    }

    const roastedBeans = this.allStoredBeans.filter(
      (e) =>
        e.bean_roast_information &&
        e.bean_roast_information.bean_uuid === _uuid,
    );
    return roastedBeans;
  }

  public getAllRoastedBeansForRoastingMachine(_uuid: string) {
    if (this.allStoredBeans.length <= 0) {
      // Load just if needed, performance reasons
      this.allStoredBeans = this.uiBeanStorage.getAllEntries();
    }

    const roastedBeans = this.allStoredBeans.filter(
      (e) =>
        e.bean_roast_information &&
        e.bean_roast_information.roaster_machine === _uuid,
    );
    return roastedBeans;
  }

  public async __checkQRCodeScannerInformationPage() {
    const settings = this.uiSettingsStorage.getSettings();
    const qr_scanner_information: boolean = settings.qr_scanner_information;
    if (qr_scanner_information === false) {
      const modal = await this.modalController.create({
        component: QrCodeScannerPopoverComponent,
        id: QrCodeScannerPopoverComponent.POPOVER_ID,
      });
      await modal.present();
      await modal.onWillDismiss();
    }
  }

  public async addScannedQRBean(_scannedQRBean: ServerBean) {
    if (_scannedQRBean.error === null) {
      this.uiAnalytics.trackEvent(
        QR_TRACKING.TITLE,
        QR_TRACKING.ACTIONS.SCAN_SUCCESSFULLY,
      );
      this.uiToast.showInfoToast('QR.BEAN_SUCCESSFULLY_SCANNED');
      await this.uiAlert.showLoadingSpinner();
      const newMapper = new BeanMapper();
      const bean: Bean = await newMapper.mapServerToClientBean(_scannedQRBean);
      await this.uiAlert.hideLoadingSpinner();

      //Show the information before the popup would come up
      await this.__checkQRCodeScannerInformationPage();

      if (bean !== null) {
        const modal = await this.modalController.create({
          component: BeansAddComponent,
          id: BeansAddComponent.COMPONENT_ID,
          componentProps: { bean_template: bean, server_bean: _scannedQRBean },
        });
        await modal.present();
        await modal.onWillDismiss();
      } else {
        this.uiAlert.showMessage(
          'QR.SERVER.ERROR_OCCURED',
          'ERROR_OCCURED',
          undefined,
          true,
        );
      }
    } else {
      this.uiAnalytics.trackEvent(
        QR_TRACKING.TITLE,
        QR_TRACKING.ACTIONS.SCAN_FAILED,
      );
      await this.uiAlert.hideLoadingSpinner();
      if (_scannedQRBean.error.errorCode === 'beannotapproved') {
        this.uiAlert.showMessage(
          'QR.SERVER.BEAN_NOT_APPROVED',
          'ERROR_OCCURED',
          undefined,
          true,
        );
      } else {
        this.uiAlert.showMessage(
          'QR.SERVER.ERROR_OCCURED',
          'ERROR_OCCURED',
          undefined,
          true,
        );
      }
    }
  }

  public async addBean(_hideToastMessage: boolean = false) {
    const modal = await this.modalController.create({
      component: BeansAddComponent,
      id: BeansAddComponent.COMPONENT_ID,
      componentProps: { hide_toast_message: _hideToastMessage },
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  public async freezeBean(_bean: Bean) {
    const modal = await this.modalController.create({
      component: BeanPopoverFreezeComponent,
      id: BeanPopoverFreezeComponent.COMPONENT_ID,
      componentProps: { bean: _bean },
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  public async unfreezeBean(_bean: Bean) {
    const modal = await this.modalController.create({
      component: BeanPopoverUnfreezeComponent,
      id: BeanPopoverUnfreezeComponent.COMPONENT_ID,
      componentProps: { bean: _bean },
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  public async generateQRCode(_bean: Bean) {
    const modal = await this.modalController.create({
      component: BeanInternalShareCodeGeneratorComponent,
      id: BeanInternalShareCodeGeneratorComponent.COMPONENT_ID,
      componentProps: { bean: _bean },
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  public async repeatBean(_bean: Bean) {
    const modal = await this.modalController.create({
      component: BeansAddComponent,
      id: BeansAddComponent.COMPONENT_ID,
      componentProps: { bean_template: _bean },
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  public async addUserSharedBean(_compressedJson: string) {
    try {
      if (!_compressedJson) {
        throw new Error('The code of the shared bean is empty');
      }
      const encoded = this.uiHelper.decode(_compressedJson);

      const protoBean = BeanProto.decode(encoded);

      // Remove all undefined keys to prevent issues down the line. The rest
      // of the application does not expect values to be explicitly set to
      // undefined. Instead, the values are simply not present.
      for (const key of Object.keys(protoBean)) {
        if (protoBean[key] === undefined) {
          delete protoBean[key];
        }
      }

      const bean: Bean = new Bean();
      bean.initializeBySharedProtoBean(protoBean);
      /**we don't want this property to be saved**/
      delete bean['external_images'];
      bean.shared = true;
      bean.attachments = [];
      bean.favourite = false;
      bean.rating = 0;
      // Links of older versions carry the archived state of the sender.
      bean.finished = false;
      bean.config = new Config();

      await this.downloadAndAddAttachAttachments(
        bean,
        protoBean.external_images,
      );

      // Empty it.
      const newPredefinedFlavors = {};
      if (protoBean.cupped_flavor?.predefined_flavors?.length > 0) {
        for (const flavKey of protoBean.cupped_flavor.predefined_flavors) {
          newPredefinedFlavors[flavKey] = true;
        }
      }
      bean.cupped_flavor.predefined_flavors = newPredefinedFlavors;

      if (bean.bean_information && Object.keys(bean.bean_information)) {
      } else {
        bean.bean_information = [];
      }

      bean.beanMix = {
        0: 'UNKNOWN' as BEAN_MIX_ENUM,
        1: 'SINGLE_ORIGIN' as BEAN_MIX_ENUM,
        2: 'BLEND' as BEAN_MIX_ENUM,
      }[protoBean.beanMix];

      bean.roast = {
        0: 'UNKNOWN' as ROASTS_ENUM,
        1: 'CINNAMON_ROAST' as ROASTS_ENUM,
        2: 'AMERICAN_ROAST' as ROASTS_ENUM,
        3: 'NEW_ENGLAND_ROAST' as ROASTS_ENUM,
        4: 'HALF_CITY_ROAST' as ROASTS_ENUM,
        5: 'MODERATE_LIGHT_ROAST' as ROASTS_ENUM,
        6: 'CITY_ROAST' as ROASTS_ENUM,
        7: 'CITY_PLUS_ROAST' as ROASTS_ENUM,
        8: 'FULL_CITY_ROAST' as ROASTS_ENUM,
        9: 'FULL_CITY_PLUS_ROAST' as ROASTS_ENUM,
        10: 'ITALIAN_ROAST' as ROASTS_ENUM,
        11: 'VIEANNA_ROAST' as ROASTS_ENUM,
        12: 'FRENCH_ROAST' as ROASTS_ENUM,
        13: 'CUSTOM_ROAST' as ROASTS_ENUM,
      }[protoBean.roast];

      bean.bean_roasting_type = {
        0: 'UNKNOWN' as BEAN_ROASTING_TYPE_ENUM,
        1: 'FILTER' as BEAN_ROASTING_TYPE_ENUM,
        2: 'ESPRESSO' as BEAN_ROASTING_TYPE_ENUM,
        3: 'OMNI' as BEAN_ROASTING_TYPE_ENUM,
      }[protoBean.bean_roasting_type];

      await this.uiAlert.hideLoadingSpinner();
      const modal = await this.modalController.create({
        component: BeansAddComponent,
        id: BeansAddComponent.COMPONENT_ID,
        componentProps: { bean_template: bean, user_shared_bean: bean },
      });
      await modal.present();
      await modal.onWillDismiss();
    } catch (ex) {
      this.uiLog.error(ex.message);
      // Before the message, which would wait behind the spinner.
      await this.uiAlert.hideLoadingSpinner();
      await this.uiAlert.showMessage(
        'USER_BEAN_SHARE_CODE_UNREADABLE',
        'ERROR_OCCURED',
        undefined,
        true,
      );
    } finally {
      this.uiAlert.hideLoadingSpinner();
    }
  }

  public async downloadAndAddAttachAttachments(
    _bean: Bean,
    attachments: Array<string>,
  ) {
    for (const url of attachments) {
      try {
        const response = await firstValueFrom(
          this.http.head(url, { observe: 'response' }),
        );
        const contentType = response.headers.get('Content-Type');
        let fileExtension = '';

        if (contentType === 'image/jpeg' || contentType === 'image/jpg') {
          fileExtension = '.jpg';
        } else if (contentType === 'image/png') {
          fileExtension = '.png';
        }

        if (fileExtension) {
          const entry: string = await this.uiFileHelper.downloadExternalFile(
            url,
            undefined,
            fileExtension,
          );
          _bean.attachments.push(entry);
        }
      } catch (ex) {
        this.uiLog.error('Error downloading attachments', ex);
      }
    }
  }

  public async addRoastedBean(_greenBean: GreenBean) {
    const modal = await this.modalController.create({
      component: BeansAddComponent,
      id: BeansAddComponent.COMPONENT_ID,
      componentProps: { greenBean: _greenBean },
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  public async showBeans(_beanList: Array<Bean>) {
    const modal = await this.modalController.create({
      component: BeanPopoverListComponent,
      id: BeanPopoverListComponent.COMPONENT_ID,
      componentProps: { beansList: _beanList },
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  public async editBean(_bean: Bean) {
    const modal = await this.modalController.create({
      component: BeansEditComponent,
      id: BeansEditComponent.COMPONENT_ID,
      componentProps: { bean: _bean },
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  private findBeanByInternalShareCode(internalShareCode: string) {
    const allEntries = this.uiBeanStorage.getAllEntries();
    const bean = allEntries.find(
      (b) => b.internal_share_code === internalShareCode,
    );
    return bean;
  }
  public async detailBeanByInternalShareCode(internalShareCode: string) {
    const bean = this.findBeanByInternalShareCode(internalShareCode);
    if (bean) {
      await this.detailBean(bean);
    }
  }

  public async chooseNFCTagAction() {
    const actionSheet = await this.actionSheetCtrl.create({
      header: this.translate.instant('BEAN_CODE_ON_ACTION_SCANNED_TITLE'),
      buttons: [
        {
          text: this.translate.instant('BEAN_CODE_ACTION.START_BREW'),
          data: {
            action: BEAN_CODE_ACTION.START_BREW,
          },
        },
        {
          text: this.translate.instant(
            'BEAN_CODE_ACTION.START_BREW_CHOOSE_PREPARATION',
          ),
          data: {
            action: BEAN_CODE_ACTION.START_BREW_CHOOSE_PREPARATION,
          },
        },
        {
          text: this.translate.instant('BEAN_CODE_ACTION.REPEAT_LAST_BREW'),
          data: {
            action: BEAN_CODE_ACTION.REPEAT_LAST_BREW,
          },
        },
        {
          text: this.translate.instant('BEAN_CODE_ACTION.EDIT'),
          data: {
            action: BEAN_CODE_ACTION.EDIT,
          },
        },
        {
          text: this.translate.instant('BEAN_CODE_ACTION.DETAIL'),
          data: {
            action: BEAN_CODE_ACTION.DETAIL,
          },
        },
      ],
    });

    await actionSheet.present();

    const data = await actionSheet.onWillDismiss();
    if (data && data.data !== undefined) {
      return data.data.action;
    }
    return undefined;
  }
  public async editBeanByInternalShareCode(internalShareCode: string) {
    const bean = this.findBeanByInternalShareCode(internalShareCode);
    if (bean) {
      await this.editBean(bean);
    }
  }

  public async detailBean(_bean: Bean) {
    const modal = await this.modalController.create({
      component: BeansDetailComponent,
      id: BeansDetailComponent.COMPONENT_ID,
      componentProps: { bean: _bean },
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  public async archiveBeanWithRatingQuestion(_bean: Bean) {
    this.uiAnalytics.trackEvent(
      BEAN_TRACKING.TITLE,
      BEAN_TRACKING.ACTIONS.ARCHIVE,
    );

    const modal = await this.modalController.create({
      component: BeanArchivePopoverComponent,
      cssClass: 'popover-actions',
      id: BeanArchivePopoverComponent.COMPONENT_ID,
      breakpoints: [0, 0.75, 1],
      initialBreakpoint: 0.75,
      componentProps: {
        bean: _bean,
      },
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  public async cupBean(_bean: Bean) {
    const modal = await this.modalController.create({
      component: BrewCuppingComponent,
      id: BrewCuppingComponent.COMPONENT_ID,
      componentProps: { bean: _bean },
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  public generateFrozenId() {
    return newFrozenId();
  }

  public logUsedBeanParameters() {
    const settings = this.uiSettingsStorage.getSettings();
    const keys = Object.keys(settings.bean_manage_parameters);
    const events: Array<{
      category: string;
      action: string;
      name?: string;
      value?: number;
    }> = [];

    for (const key of keys) {
      if (settings.bean_manage_parameters[key] === true) {
        events.push({
          category: BEAN_TRACKING.TITLE,
          action: BEAN_TRACKING.ACTIONS.BEAN_PARAMETER_USED,
          name: key,
        });
      }
    }

    if (events.length > 0) {
      this.uiAnalytics.trackBulkEvents(events);
    }
  }
}
