import { HttpClient } from '@angular/common/http';
import { inject, Service } from '@angular/core';

import { ActionSheetController, ModalController } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';

import { BeanInternalShareCodeGeneratorComponent } from '../app/beans/bean-internal-share-code-generator/bean-internal-share-code-generator.component';
import type { BeanMenu } from '../app/beans/bean-menu';
import { BeanPopoverListComponent } from '../app/beans/bean-popover-list/bean-popover-list.component';
import { CuppingPageComponent } from '../app/cupping/cupping-page/cupping-page.component';
import { openFormModal } from '../app/equipment/equipment-form';
import { Bean } from '../classes/bean/bean';
import { Brew } from '../classes/brew/brew';
import { errorSummary } from '../classes/log/logSummary';
import { Config } from '../classes/objectConfig/objectConfig';
import { openSheet } from '../components/ui/sheet/open-sheet';
import BEAN_TRACKING from '../data/tracking/beanTracking';
import QR_TRACKING from '../data/tracking/qrTracking';
import { BEAN_CODE_ACTION } from '../enums/beans/beanCodeAction';
import { BEAN_ROASTING_TYPE_ENUM } from '../enums/beans/beanRoastingType';
import { BEAN_MIX_ENUM } from '../enums/beans/mix';
import { ROASTS_ENUM } from '../enums/beans/roasts';
import { BeanProto } from '../generated/src/classes/bean/bean';
import { BeanMapper } from '../mapper/bean/beanMapper';
import { ServerBean } from '../models/bean/serverBean';
import { QrCodeScannerPopoverComponent } from '../popover/qr-code-scanner-popover/qr-code-scanner-popover.component';
import { ShowBean } from '../stores/beans/bean-action-rules';
import { newFrozenId } from '../stores/beans/bean-form-rules';
import { rebuyTemplate } from '../stores/beans/bean-page-rules';
import { BeanUsageStore } from '../stores/beans/bean-usage.store';
import { PacksDone } from '../stores/beans/pack-group-commands';
import { PackPart } from '../stores/beans/pack-page-rules';
import { BrewUsageStore } from '../stores/brews/brew-usage.store';
import { ScreenLoader } from './screenLoader/screen-loader.service';
import { TabletLayoutService } from './tabletLayout/tablet-layout.service';
import { UIAlert } from './uiAlert';
import { UIAnalytics } from './uiAnalytics';
import { UIBeanStorage } from './uiBeanStorage';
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
  private readonly brewUsage = inject(BrewUsageStore);
  private readonly beanUsage = inject(BeanUsageStore);
  private readonly uiBeanStorage = inject(UIBeanStorage);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly modalController = inject(ModalController);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly screens = inject(ScreenLoader);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiToast = inject(UIToast);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly uiHelper = inject(UIHelper);
  private readonly actionSheetCtrl = inject(ActionSheetController);
  private readonly translate = inject(TranslateService);
  private readonly uiLog = inject(UILog);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly http = inject(HttpClient);
  /** Counted for the ids of pages that can lie over another of their kind. */
  private windows = 0;

  private static instance: UIBeanHelper;

  constructor() {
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

  public getAllBrewsForThisBean(_uuid: string): Array<Brew> {
    return this.brewUsage.brewsOf('bean', _uuid);
  }

  public getUsedWeightPerBean(): Map<string, number> {
    const used = new Map<string, number>();
    for (const [bean, usage] of this.beanUsage.usage()) {
      used.set(bean, usage.grams);
    }
    return used;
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
      await this.uiAlert.showLoadingSpinner('WAIT.BEAN');
      const newMapper = new BeanMapper();
      const bean: Bean = await newMapper.mapServerToClientBean(_scannedQRBean);
      await this.uiAlert.hideLoadingSpinner();

      //Show the information before the popup would come up
      await this.__checkQRCodeScannerInformationPage();

      if (bean !== null) {
        await this.openBeanForm({ template: bean });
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

  public async addBean(_hideToastMessage: boolean = false): Promise<void> {
    await this.openBeanForm({ hideToastMessage: _hideToastMessage });
  }

  /**
   * The bean page; resolves the role it closed with, which may ask for the
   * scan or the import from photos (`BEAN_FORM_SCAN_ROLE`, `BEAN_FORM_AI_ROLE`).
   */
  public async openBeanForm(
    props: Record<string, unknown> = {},
  ): Promise<string | undefined> {
    return (await this.beanFormClosed(props))?.role;
  }

  /**
   * The bean page for a bag bought again; resolves what was stored, or
   * undefined when it was closed without saving. The caller says so.
   */
  public async rebuyInForm(
    props: Record<string, unknown>,
  ): Promise<PacksDone | undefined> {
    const closed = await this.beanFormClosed<PacksDone>({
      ...props,
      hideToastMessage: true,
    });
    return closed?.data;
  }

  private async beanFormClosed<T>(
    props: Record<string, unknown>,
  ): Promise<{ data?: T; role?: string } | undefined> {
    // Loaded when first opened, so the start bundle leaves it out.
    const loaded = await this.screens.load(
      () => import('../app/beans/bean-form/bean-form.component'),
    );
    if (!loaded) {
      return undefined;
    }
    return openFormModal<T>(
      this.modalController,
      loaded.BeanFormComponent,
      props,
    );
  }

  public async generateQRCode(_bean: Bean) {
    await openSheet(this.modalController, {
      component: BeanInternalShareCodeGeneratorComponent,
      id: BeanInternalShareCodeGeneratorComponent.COMPONENT_ID,
      props: { bean: _bean },
      tablet: this.tabletLayout.tablet(),
      focus: 'title',
    });
  }

  public async repeatBean(_bean: Bean) {
    await this.openBeanForm({ template: rebuyTemplate(_bean) });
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
      // The photos of a shared bean are downloaded for it already.
      await this.openBeanForm({ template: bean, reuseAttachments: true });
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
        this.uiLog.error('Error downloading attachments', errorSummary(ex));
      }
    }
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
    await this.openBeanForm({ bean: _bean });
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

  /**
   * `showInList`: shows a bag bought from the details in the list they close
   * to; `undoneInList` is called once what closed them was taken back.
   * `fromPacks`: opened from the page of all its bags, to which it leads back.
   */
  public async detailBean(
    _bean: Bean,
    showInList?: ShowBean,
    undoneInList?: () => void,
    fromPacks = false,
  ) {
    const loaded = await this.screens.load(
      () => import('../app/beans/beans-detail/beans-detail.component'),
    );
    if (!loaded) {
      return;
    }
    const { BeansDetailComponent } = loaded;
    // The details of another bean, or of this one, may lie below the page of the bags.
    const modalId = fromPacks
      ? `${BeansDetailComponent.COMPONENT_ID}-${++this.windows}`
      : BeansDetailComponent.COMPONENT_ID;
    const modal = await this.modalController.create({
      component: BeansDetailComponent,
      id: modalId,
      cssClass: 'bq-detail-modal',
      componentProps: {
        bean: _bean,
        ...(fromPacks ? { fromPacks, modalId } : {}),
        ...(showInList ? { showInList } : {}),
        ...(undoneInList ? { undoneInList } : {}),
      },
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  /**
   * The page of the bags of one coffee or of the portions of one bag (`PackGroupStore.keyOf`);
   * `part` leads to its frozen or archived bags, the others are as in `detailBean`.
   */
  public async showPacks(
    packs: string,
    menu: BeanMenu,
    {
      part,
      show,
      undone,
    }: { part?: PackPart; show?: ShowBean; undone?: () => void } = {},
  ): Promise<void> {
    const loaded = await this.screens.load(
      () => import('../app/beans/bean-packs/bean-packs.component'),
    );
    if (!loaded) {
      return;
    }
    const { BeanPacksComponent } = loaded;
    const modalId = `${BeanPacksComponent.COMPONENT_ID}-${++this.windows}`;
    const modal = await this.modalController.create({
      component: BeanPacksComponent,
      id: modalId,
      cssClass: 'bq-detail-modal',
      componentProps: {
        packs,
        modalId,
        menu,
        details: (...args: Parameters<UIBeanHelper['detailBean']>) =>
          this.detailBean(...args),
        ...(part ? { target: { part } } : {}),
        ...(show ? { showInList: show } : {}),
        ...(undone ? { undoneInList: undone } : {}),
      },
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  public async cupBean(_bean: Bean) {
    this.uiAnalytics.trackEvent(
      BEAN_TRACKING.TITLE,
      BEAN_TRACKING.ACTIONS.CUPPING,
    );
    await CuppingPageComponent.open(this.modalController, {
      kind: 'bean',
      uuid: _bean.config.uuid,
      context: [_bean.name, this.translate.instant('BEAN_DETAIL_TITLE')]
        .filter(Boolean)
        .join(' · '),
    });
  }

  public generateFrozenId() {
    return newFrozenId();
  }
}
