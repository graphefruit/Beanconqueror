import { HttpClient } from '@angular/common/http';
import { inject, Injector, Service } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { PreparationAddComponent } from '../app/preparation/preparation-add/preparation-add.component';
import { PreparationConnectedDeviceComponent } from '../app/preparation/preparation-connected-device/preparation-connected-device.component';
import { PreparationDetailComponent } from '../app/preparation/preparation-detail/preparation-detail.component';
import { PreparationEditToolComponent } from '../app/preparation/preparation-edit-tool/preparation-edit-tool.component';
import { PreparationEditComponent } from '../app/preparation/preparation-edit/preparation-edit.component';
import { PreparationSortToolsComponent } from '../app/preparation/preparation-sort-tools/preparation-sort-tools.component';
import { Brew } from '../classes/brew/brew';
import { Config } from '../classes/objectConfig/objectConfig';
import { Preparation } from '../classes/preparation/preparation';
import { PreparationTool } from '../classes/preparation/preparationTool';
import {
  makePreparationDevice,
  PreparationDeviceType,
} from '../classes/preparationDevice';
import { BluetoothPreparationDevice } from '../classes/preparationDevice/bluetoothPreparationDevice';
import { PreparationDevice } from '../classes/preparationDevice/preparationDevice';
import PREPARATION_TRACKING from '../data/tracking/preparationTracking';
import { IPreparation } from '../interfaces/preparation/iPreparation';
import { DeepReadonly } from '../stores/core/read-only';
import {
  PreparationStore,
  toLegacyPreparation,
} from '../stores/preparations/preparation.store';
import { UIAnalytics } from './uiAnalytics';
import { UIBrewStorage } from './uiBrewStorage';
import { UIHelper } from './uiHelper';
import { UISettingsStorage } from './uiSettingsStorage';
import { UIToast } from './uiToast';

/**
 * Handles every helping functionalities
 */

@Service()
export class UIPreparationHelper {
  private readonly uiBrewStorage = inject(UIBrewStorage);
  private readonly modalController = inject(ModalController);
  private readonly uiHelper = inject(UIHelper);
  private readonly translate = inject(TranslateService);
  private readonly httpClient = inject(HttpClient);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiToast = inject(UIToast);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly injector = inject(Injector);

  private allStoredBrews: Array<Brew> = [];

  public static instance: UIPreparationHelper;

  public static getInstance(): UIPreparationHelper {
    if (UIPreparationHelper.instance) {
      return UIPreparationHelper.instance;
    }

    return undefined;
  }

  constructor() {
    if (UIPreparationHelper.instance === undefined) {
      UIPreparationHelper.instance = this;
    }

    this.uiBrewStorage.attachOnEvent().subscribe((_val) => {
      // If an brew is deleted, we need to reset our array for the next call.
      this.allStoredBrews = [];
    });
  }

  public getAllBrewsForThisPreparation(_uuid: string): Array<Brew> {
    if (this.allStoredBrews.length <= 0) {
      // Load just if needed, performance reasons
      this.allStoredBrews = this.uiBrewStorage.getAllEntries();
    }

    const brewsForPreparation: Array<Brew> = [];
    const brews: Array<Brew> = this.allStoredBrews;
    const preparationUUID: string = _uuid;
    for (const brew of brews) {
      if (brew.method_of_preparation === preparationUUID) {
        brewsForPreparation.push(brew);
      }
    }
    return brewsForPreparation;
  }

  public async addPreparation(_hideToastMessage: boolean = false) {
    const modal = await this.modalController.create({
      component: PreparationAddComponent,
      showBackdrop: true,
      id: PreparationAddComponent.COMPONENT_ID,
      componentProps: { hide_toast_message: _hideToastMessage },
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  public async editPreparation(_preparation: DeepReadonly<IPreparation>) {
    const modal = await this.modalController.create({
      component: PreparationEditComponent,
      componentProps: { preparation: _preparation },
      id: PreparationEditComponent.COMPONENT_ID,
    });
    await modal.present();
    await modal.onWillDismiss();
  }
  /**
   * The dialog stores the connection of the stored method. A `Preparation`
   * passed in takes it on afterwards: the barista mode holds the one of its
   * brew, which its machine reads.
   */
  public async connectDevice(
    _preparation: DeepReadonly<IPreparation> | Preparation,
  ) {
    this.uiAnalytics.trackEvent(
      PREPARATION_TRACKING.TITLE,
      PREPARATION_TRACKING.ACTIONS.CONNECT_DEVICE,
    );
    const modal = await this.modalController.create({
      component: PreparationConnectedDeviceComponent,
      componentProps: { preparation: _preparation },
      id: PreparationConnectedDeviceComponent.COMPONENT_ID,
    });
    await modal.present();
    await modal.onWillDismiss();
    if (_preparation instanceof Preparation) {
      // Taken when needed: the store is created with its first use.
      const stored = this.injector
        .get(PreparationStore)
        .entries()
        .find((entry) => entry.config.uuid === _preparation.config.uuid);
      if (stored) {
        _preparation.initializeByObject(toLegacyPreparation(stored));
      }
    }
  }

  /** Resolves whether the dialog has stored the preparation. */
  public async editPreparationTool(
    _preparation: Preparation,
    _preparationTool: PreparationTool,
  ): Promise<boolean> {
    const modal = await this.modalController.create({
      component: PreparationEditToolComponent,
      componentProps: {
        preparation: _preparation,
        preparationTool: _preparationTool,
      },
      id: PreparationEditToolComponent.COMPONENT_ID,
      cssClass: 'popover-actions',
      breakpoints: [0, 0.5, 0.75, 1],
      initialBreakpoint: 0.75,
    });
    await modal.present();
    return (await modal.onWillDismiss()).role === 'saved';
  }

  public async sortPreparationTools(_preparation: Preparation) {
    const modal = await this.modalController.create({
      component: PreparationSortToolsComponent,
      id: PreparationSortToolsComponent.COMPONENT_ID,
      componentProps: { preparation: _preparation },
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  public async detailPreparation(_preparation: DeepReadonly<IPreparation>) {
    const modal = await this.modalController.create({
      component: PreparationDetailComponent,
      id: PreparationDetailComponent.COMPONENT_ID,
      componentProps: { preparation: _preparation },
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  /** A copy of the method to add as a new one: new ids, no photos. */
  public copyPreparation(_preparation: Preparation): Preparation {
    const clonedPreparation: Preparation =
      this.uiHelper.cloneData(_preparation);
    // Reset the id and the timestamp, so we'll create a new one
    clonedPreparation.config = new Config();
    clonedPreparation.name =
      this.translate.instant('COPY') + ' ' + clonedPreparation.name;

    const newTools: Array<PreparationTool> = this.uiHelper.cloneData(
      clonedPreparation.tools,
    );
    clonedPreparation.tools = [];
    for (const tool of newTools) {
      const newTool: PreparationTool = this.uiHelper.cloneData(tool);
      clonedPreparation.addToolByObject(newTool);
    }

    // No attachments.
    clonedPreparation.attachments = [];
    return clonedPreparation;
  }

  public getConnectedDevice(_preparation: Preparation): PreparationDevice {
    if (
      _preparation.connectedPreparationDevice.type !==
      PreparationDeviceType.NONE
    ) {
      // For HTTP-based devices: require a URL
      // For Bluetooth-based devices: require a bluetoothId (first-class field
      //   or backwards-compatible location in customParams)
      const candidate = makePreparationDevice(
        _preparation.connectedPreparationDevice.type,
        this.httpClient,
        _preparation,
      );
      if (!candidate) {
        return null;
      }
      if (candidate instanceof BluetoothPreparationDevice) {
        // Bluetooth device is ready when it has an ID
        return candidate.getBluetoothId() ? candidate : null;
      }
      // HTTP device is ready when it has a URL
      return _preparation.connectedPreparationDevice.url ? candidate : null;
    }
    return null;
  }

  /**
   * Syncs a saved brew back to the connected machine, if the machine supports
   * it (see PreparationDevice.syncBrew()). Called after a brew was added or
   * edited.
   *
   * This is meant to be called without awaiting it: It never throws and just
   * informs the user with a toast, so saving a brew is not blocked by a
   * machine which is switched off.
   */
  public async doMachineSpecificSyncs(_brew: Brew): Promise<void> {
    try {
      const preparation = _brew?.getPreparation();
      if (!preparation) {
        return;
      }
      const device = this.getConnectedDevice(preparation);
      if (!device) {
        return;
      }
      const messageKey = await device.syncBrew(
        _brew,
        this.uiSettingsStorage.getSettings(),
      );
      if (messageKey) {
        await this.uiToast.showInfoToast(messageKey);
      }
    } catch {
      // A failing sync must not affect the saved brew
    }
  }
}
