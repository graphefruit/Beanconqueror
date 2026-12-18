import { HttpClient } from '@angular/common/http';
import { inject, Injector, Service } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { PreparationAddComponent } from '../app/preparation/preparation-add/preparation-add.component';
import { PreparationEditToolComponent } from '../app/preparation/preparation-edit-tool/preparation-edit-tool.component';
import { PreparationFormComponent } from '../app/preparation/preparation-edit/preparation-form.component';
import { PreparationSortToolsComponent } from '../app/preparation/preparation-sort-tools/preparation-sort-tools.component';
import { Brew } from '../classes/brew/brew';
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
import { ScreenLoader } from './screenLoader/screen-loader.service';
import { UIAnalytics } from './uiAnalytics';
import { UISettingsStorage } from './uiSettingsStorage';
import { UIToast } from './uiToast';

/** The GaggiMate could not be reached to write the notes of a brew. */
const WRITE_BACK_FAILED =
  'PREPARATION_DEVICE.TYPE_GAGGIMATE.WRITE_BACK_NOTES_ERROR';

/**
 * Handles every helping functionalities
 */
@Service()
export class UIPreparationHelper {
  private readonly modalController = inject(ModalController);
  private readonly httpClient = inject(HttpClient);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiToast = inject(UIToast);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly injector = inject(Injector);
  private readonly screens = inject(ScreenLoader);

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
  }

  public async addPreparation(_hideToastMessage = false) {
    const modal = await this.modalController.create({
      component: PreparationAddComponent,
      showBackdrop: true,
      id: PreparationAddComponent.COMPONENT_ID,
      componentProps: { hide_toast_message: _hideToastMessage },
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  public editPreparation(_preparation: DeepReadonly<IPreparation>) {
    return PreparationFormComponent.open(this.modalController, {
      preparation: _preparation,
    });
  }

  /**
   * The form of a copy of the method (`duplicatePreparation`): only "Save"
   * adds it, without the machine, which stays with the method.
   */
  public duplicatePreparation(_preparation: DeepReadonly<IPreparation>) {
    return PreparationFormComponent.open(this.modalController, {
      copyOf: _preparation,
    });
  }
  /**
   * A method without a machine gets the wizard "Connect machine"; one with a
   * machine shows its machine page. Both store on their own. A `Preparation`
   * passed in takes the stored connection on afterwards: the barista mode
   * holds the one of its brew, which its machine reads. Resolves the type of
   * the machine the wizard connected, `NONE` when it connected none.
   */
  public async connectDevice(
    _preparation: DeepReadonly<IPreparation> | Preparation,
  ): Promise<PreparationDeviceType> {
    this.uiAnalytics.trackEvent(
      PREPARATION_TRACKING.TITLE,
      PREPARATION_TRACKING.ACTIONS.CONNECT_DEVICE,
    );
    // Taken when needed: the store is created with its first use.
    const store = this.injector.get(PreparationStore);
    const stored = () =>
      store
        .entries()
        .find((entry) => entry.config.uuid === _preparation.config.uuid);
    const method = stored() ?? _preparation;
    let connected = false;
    // Loaded when needed: the machine screens use this helper themselves.
    if (method.connectedPreparationDevice.type === PreparationDeviceType.NONE) {
      const wizard = await this.screens.load(
        () => import('../app/preparation/machine/machine-wizard.component'),
      );
      if (!wizard) {
        return PreparationDeviceType.NONE;
      }
      const { MachineWizardComponent } = wizard;
      connected = await MachineWizardComponent.open(
        this.modalController,
        method,
      );
    } else {
      const page = await this.screens.load(
        () => import('../app/preparation/machine/machine.page'),
      );
      if (!page) {
        return PreparationDeviceType.NONE;
      }
      const { MachinePage } = page;
      const modal = await this.modalController.create({
        component: MachinePage,
        componentProps: { uuid: method.config.uuid },
        id: MachinePage.COMPONENT_ID,
      });
      await modal.present();
      await modal.onWillDismiss();
    }
    const after = stored();
    if (_preparation instanceof Preparation && after) {
      _preparation.initializeByObject(toLegacyPreparation(after));
    }
    return (
      (connected && after?.connectedPreparationDevice.type) ||
      PreparationDeviceType.NONE
    );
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

  /**
   * The fields of a stored method in their dialog, which stores them itself;
   * or of a method being added (`adding`), which it changes in place. Loaded
   * when needed: the method model reaches this helper, the fields the model.
   */
  public async editCustomParameters(
    _preparation: DeepReadonly<IPreparation>,
    adding?: Preparation,
    tab: 'form' | 'card' = 'form',
  ) {
    this.uiAnalytics.trackEvent(
      PREPARATION_TRACKING.TITLE,
      PREPARATION_TRACKING.ACTIONS.CUSTOM_PARAMETERS,
    );
    const loaded = await this.screens.load(
      () =>
        import('../app/preparation/preparation-custom-parameters/preparation-custom-parameters.component'),
    );
    if (!loaded) {
      return;
    }
    const { PreparationCustomParametersComponent } = loaded;
    const modal = await this.modalController.create({
      component: PreparationCustomParametersComponent,
      componentProps: { preparation: _preparation, adding, tab },
      id: PreparationCustomParametersComponent.COMPONENT_ID,
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  /**
   * The detail of the method as a modal, e.g. over a brew. Loaded when
   * needed: the page reaches the brew helper, which reaches this one.
   */
  public async detailPreparation(_preparation: DeepReadonly<IPreparation>) {
    const loaded = await this.screens.load(
      () =>
        import('../app/preparation/preparation-detail-page/preparation-detail.page'),
    );
    if (!loaded) {
      return;
    }
    const { PreparationDetailPage } = loaded;
    const modal = await this.modalController.create({
      component: PreparationDetailPage,
      id: PreparationDetailPage.COMPONENT_ID,
      componentProps: { uuid: _preparation.config.uuid },
    });
    await modal.present();
    await modal.onWillDismiss();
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
      if (messageKey === WRITE_BACK_FAILED) {
        // The machine was off or in another network: it may be back now.
        if (await this.uiToast.showRetryToast(messageKey)) {
          await this.doMachineSpecificSyncs(_brew);
        }
      } else if (messageKey) {
        await this.uiToast.showInfoToast(messageKey);
      }
    } catch {
      // A failing sync must not affect the saved brew
    }
  }
}
