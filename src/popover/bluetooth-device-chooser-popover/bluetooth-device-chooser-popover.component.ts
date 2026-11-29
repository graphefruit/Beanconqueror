import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnDestroy,
  OnInit,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonButton,
  IonCard,
  IonCardContent,
  IonCol,
  IonContent,
  IonFooter,
  IonHeader,
  IonItem,
  IonRadio,
  IonRadioGroup,
  IonRow,
  IonSpinner,
  ModalController,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { refreshOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { finalize, Subscription, tap } from 'rxjs';

import { BluetoothTypes, ScaleType, sleep } from '../../classes/devices';
import { Preparation } from '../../classes/preparation/preparation';
import { Settings } from '../../classes/settings/settings';
import { HeaderButtonComponent } from '../../components/header/header-button.component';
import { HeaderComponent } from '../../components/header/header.component';
import BLUETOOTH_TRACKING from '../../data/tracking/bluetoothTracking';
import SETTINGS_TRACKING from '../../data/tracking/settingsTracking';
import { Announcer } from '../../services/a11y/announcer.service';
import { CoffeeBluetoothDevicesService } from '../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIPreparationStorage } from '../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../services/uiSettingsStorage';

/** A supported device the search reports. */
interface FoundDevice {
  id: string;
  type: string;
  name?: string;
}

@Component({
  selector: 'app-bluetooth-device-chooser-popover',
  templateUrl: './bluetooth-device-chooser-popover.component.html',
  styleUrls: ['./bluetooth-device-chooser-popover.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    TranslatePipe,
    IonHeader,
    IonContent,
    IonButton,
    HeaderComponent,
    HeaderButtonComponent,
    IonCard,
    IonCardContent,
    IonRadioGroup,
    IonItem,
    IonRadio,
    IonSpinner,
    IonFooter,
    IonRow,
    IonCol,
  ],
})
export class BluetoothDeviceChooserPopoverComponent
  implements OnInit, OnDestroy
{
  private readonly bleManager = inject(CoffeeBluetoothDevicesService);
  private readonly modalController = inject(ModalController);
  private readonly platform = inject(Platform);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiPreparationStorage = inject(UIPreparationStorage);
  private readonly announcer = inject(Announcer);
  private readonly translate = inject(TranslateService);

  public static POPOVER_ID: string = 'bluetooth-device-chooser-popover';
  // Set through the modal's componentProps by whoever opens the chooser.
  public readonly bluetoothTypeSearch = input<BluetoothTypes>();

  private subscriptionToSearchDevices: Subscription;
  public readonly deviceSelection = signal('');
  public readonly foundDevices = signal<FoundDevice[]>([]);
  private settings: Settings;
  /** Undefined until the first search starts. */
  public readonly searchRunning = signal<boolean | undefined>(undefined);
  /** Text key of why the search cannot find devices; the next search that passes the checks clears it. */
  public readonly searchHint = signal<string | undefined>(undefined);
  public readonly nothingFound = computed(
    () => this.foundDevices().length === 0 && this.searchRunning() === false,
  );

  constructor() {
    addIcons({ refreshOutline });
  }

  public ngOnInit() {
    this.settings = this.uiSettingsStorage.getSettings();
    this.searchDevices();
  }

  public research() {
    this.deviceSelection.set('');
    this.foundDevices.set([]);
    this.searchDevices();
  }

  /** Asks for what is missing and returns the text key of what is still missing then. */
  private async checkPermissions(): Promise<string | undefined> {
    if (this.platform.is('ios')) {
      await this.uiAlert.showLoadingSpinner();
      await this.bleManager.enableIOSBluetooth();
      await this.uiAlert.hideLoadingSpinner();
    }

    let hasLocationPermission: boolean =
      await this.bleManager.hasLocationPermission();
    if (!hasLocationPermission) {
      await this.uiAlert.showMessage(
        'BLUETOOTH_REQUEST_PERMISSION.LOCATION',
        undefined,
        undefined,
        true,
      );
      hasLocationPermission =
        await this.bleManager.requestLocationPermissions();
    }

    let hasBluetoothPermission: boolean =
      await this.bleManager.hasBluetoothPermission();
    if (!hasBluetoothPermission) {
      await this.uiAlert.showMessage(
        'BLUETOOTH_REQUEST_PERMISSION.BLUETOOTH',
        undefined,
        undefined,
        true,
      );
      hasBluetoothPermission =
        await this.bleManager.requestBluetoothPermissions();
    }
    if (!hasLocationPermission || !hasBluetoothPermission) {
      return 'BLUETOOTH_DEVICE_CHOOSER_HINT.PERMISSION_MISSING';
    }

    const bleEnabled: boolean = await this.bleManager.isBleEnabled();
    if (bleEnabled === false) {
      await this.uiAlert.showMessage(
        'BLUETOOTH_NOT_ENABLED',
        undefined,
        undefined,
        true,
      );
      return 'BLUETOOTH_DEVICE_CHOOSER_HINT.BLUETOOTH_OFF';
    }
    return undefined;
  }

  private announce(key: string) {
    this.announcer.announce(this.translate.instant(key));
  }

  private async searchDevices() {
    const hint = await this.checkPermissions();
    this.searchHint.set(hint);
    if (hint) {
      this.announce(hint);
    }
    await this.destroySearchSubscription();

    const searchType = this.bluetoothTypeSearch();
    let connectedId = '';
    if (searchType === BluetoothTypes.SCALE) {
      connectedId = this.settings.scale_id;
    } else if (searchType === BluetoothTypes.PRESSURE) {
      connectedId = this.settings.pressure_id;
    } else if (searchType === BluetoothTypes.TEMPERATURE) {
      connectedId = this.settings.temperature_id;
    } else if (searchType === BluetoothTypes.TDS) {
      connectedId = this.settings.refractometer_id;
    }

    this.searchRunning.set(true);
    this.subscriptionToSearchDevices = this.bleManager
      .scanForDevicesAndReport(searchType)
      .pipe(
        // complete comes only when a search ran to its end, not when it is stopped by closing or searching again.
        tap({
          complete: () => {
            if (this.foundDevices().length === 0) {
              this.announce('NO_DEVICES_FOUND_PLEASE_TRY_AGAIN');
            }
          },
        }),
        finalize(() => {
          this.searchRunning.set(false);
        }),
      )
      .subscribe((_device: FoundDevice) => {
        /**Don't show a device which is currently connected**/
        let skipDevice: boolean = false;
        if (connectedId) {
          if (connectedId === _device.id) {
            skipDevice = true;
          }
        }
        if (skipDevice === false) {
          this.foundDevices.update((_devices) => [..._devices, _device]);
        }
      });
  }

  private async destroySearchSubscription() {
    await this.bleManager.stopScanning();
    if (this.subscriptionToSearchDevices) {
      this.subscriptionToSearchDevices.unsubscribe();
      this.subscriptionToSearchDevices = undefined;
    }
  }

  public ngOnDestroy() {
    this.destroySearchSubscription();
  }

  public async close() {
    this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      BluetoothDeviceChooserPopoverComponent.POPOVER_ID,
    );
  }

  public async connect() {
    const selection = this.deviceSelection();
    if (selection !== '') {
      const choosenDevice = this.foundDevices().find(
        (_device) => _device.id === selection,
      );
      if (choosenDevice) {
        const searchType = this.bluetoothTypeSearch();
        await this.uiAlert.showLoadingSpinner();
        if (searchType === BluetoothTypes.SCALE) {
          await this.connectScale(choosenDevice);
        } else if (searchType === BluetoothTypes.PRESSURE) {
          await this.connectPressure(choosenDevice);
        } else if (searchType === BluetoothTypes.TEMPERATURE) {
          await this.connectTemperature(choosenDevice);
        } else if (searchType === BluetoothTypes.TDS) {
          await this.connectRefractometer(choosenDevice);
        } else if (searchType === BluetoothTypes.MACHINE) {
          /**
           * After thats not the normal routine, jump out here and return the choosen mac.
           */
          this.modalController.dismiss(
            {
              dismissed: true,
              device: choosenDevice,
            },
            undefined,
            BluetoothDeviceChooserPopoverComponent.POPOVER_ID,
          );
          await this.uiAlert.hideLoadingSpinner();
          return;
        }
        await this.uiAlert.hideLoadingSpinner();
      }
    }
    this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      BluetoothDeviceChooserPopoverComponent.POPOVER_ID,
    );
  }

  private async connectScale(_choosenDevice) {
    const scale = _choosenDevice;

    if (scale) {
      try {
        await this.uiAlert.showLoadingSpinner();
        // We don't need to retry for iOS, because we just did scan before.

        // NEVER!!! Await here, else the bluetooth logic will get broken.
        await new Promise(async (resolve) => {
          this.bleManager.autoConnectScale(
            scale.type,
            scale.id,
            false,
            () => {
              resolve(undefined);
            },
            () => {
              resolve(undefined);
            },
          );
        });
      } catch (ex) {}
      await this.uiAlert.hideLoadingSpinner();
      this.settings.scale_id = scale.id;
      this.settings.scale_type = scale.type;

      this.uiAnalytics.trackEvent(
        BLUETOOTH_TRACKING.TITLE,
        BLUETOOTH_TRACKING.ACTIONS.SCALE_CONNECTED,
        scale.type,
      );

      if (
        scale.type === ScaleType.DIFLUIDMICROBALANCE ||
        scale.type === ScaleType.DIFLUIDMICROBALANCETI
      ) {
        //If there are multiple commands, and also to reset the sclae, the difluid have issues with this, therefore set delay to 300ms
        this.settings.bluetooth_command_delay = 300;
      } else if (scale.type === ScaleType.FELICITA) {
        this.settings.bluetooth_command_delay = 100;
      }

      this.uiAnalytics.trackEvent(
        SETTINGS_TRACKING.TITLE,
        SETTINGS_TRACKING.ACTIONS.SCALE.CATEGORY,
        scale.type,
      );

      await this.saveSettings();

      if (scale.type === ScaleType.SKALE || scale.type === ScaleType.DECENT) {
        // Just skale and decent has an LED.
        let skipLoop = 0;
        for (let i = 0; i < 5; i++) {
          await sleep(1000);
          const connectedScale = this.bleManager.getScale();
          if (connectedScale !== null && connectedScale !== undefined) {
            skipLoop = 1;
            try {
              connectedScale.setLed(true, true);
            } catch (ex) {}
          }
          if (skipLoop === 1) {
            break;
          }
        }
      }
    } else {
      this.uiAlert.showMessage(
        'SCALE.CONNECTION_NOT_ESTABLISHED',
        undefined,
        undefined,
        true,
      );
    }
  }

  private async connectPressure(_choosenDevice) {
    const pressureDevice = _choosenDevice;
    if (pressureDevice) {
      await this.uiAlert.showLoadingSpinner();
      try {
        // We don't need to retry for iOS, because we just did scan before.

        await new Promise(async (resolve) => {
          this.bleManager.autoConnectPressureDevice(
            pressureDevice.type,
            pressureDevice.id,
            false,
            () => {
              resolve(undefined);
            },
            () => {
              resolve(undefined);
            },
          );
        });
        // NEVER!!! Await here, else the bluetooth logic will get broken.
      } catch (ex) {}
      await this.uiAlert.hideLoadingSpinner();

      this.settings.pressure_id = pressureDevice.id;
      this.settings.pressure_type = pressureDevice.type;
      this.uiAnalytics.trackEvent(
        BLUETOOTH_TRACKING.TITLE,
        BLUETOOTH_TRACKING.ACTIONS.PRESSURE_CONNECTED,
        pressureDevice.type,
      );
      //this.uiAnalytics.trackEvent(SETTINGS_TRACKING.TITLE, SETTINGS_TRACKING.ACTIONS.SCALE.CATEGORY,scale.type);

      await this.saveSettings();
    } else {
      this.uiAlert.showMessage(
        'PRESSURE.CONNECTION_NOT_ESTABLISHED',
        undefined,
        undefined,
        true,
      );
    }
  }

  private async connectTemperature(_choosenDevice) {
    const temperatureDevice = _choosenDevice;
    if (temperatureDevice) {
      try {
        await this.uiAlert.showLoadingSpinner();
        // We don't need to retry for iOS, because we just did scan before.

        // NEVER!!! Await here, else the bluetooth logic will get broken.
        await new Promise(async (resolve) => {
          this.bleManager.autoConnectTemperatureDevice(
            temperatureDevice.type,
            temperatureDevice.id,
            false,
            () => {
              resolve(undefined);
            },
            () => {
              resolve(undefined);
            },
          );
        });
      } catch (ex) {}
      await this.uiAlert.hideLoadingSpinner();
      this.settings.temperature_id = temperatureDevice.id;
      this.settings.temperature_type = temperatureDevice.type;
      this.uiAnalytics.trackEvent(
        BLUETOOTH_TRACKING.TITLE,
        BLUETOOTH_TRACKING.ACTIONS.TEMPERATURE_CONNECTED,
        temperatureDevice.type,
      );
      //this.uiAnalytics.trackEvent(SETTINGS_TRACKING.TITLE, SETTINGS_TRACKING.ACTIONS.SCALE.CATEGORY,scale.type);

      await this.saveSettings();
    } else {
      this.uiAlert.showMessage(
        'TEMPERATURE.CONNECTION_NOT_ESTABLISHED',
        undefined,
        undefined,
        true,
      );
    }
  }

  private async connectRefractometer(_choosenDevice) {
    const refractometerDevice = _choosenDevice;
    if (refractometerDevice) {
      try {
        await this.uiAlert.showLoadingSpinner();
        // We don't need to retry for iOS, because we just did scan before.

        // NEVER!!! Await here, else the bluetooth logic will get broken.
        await new Promise(async (resolve) => {
          this.bleManager.autoConnectRefractometerDevice(
            refractometerDevice.type,
            refractometerDevice.id,
            false,
            () => {
              resolve(undefined);
            },
            () => {
              resolve(undefined);
            },
          );
        });
      } catch (ex) {}
      await this.uiAlert.hideLoadingSpinner();
      this.settings.refractometer_id = refractometerDevice.id;
      this.settings.refractometer_type = refractometerDevice.type;
      this.uiAnalytics.trackEvent(
        BLUETOOTH_TRACKING.TITLE,
        BLUETOOTH_TRACKING.ACTIONS.REFRACTOMETER_CONNECTED,
        refractometerDevice.type,
      );
      //this.uiAnalytics.trackEvent(SETTINGS_TRACKING.TITLE, SETTINGS_TRACKING.ACTIONS.SCALE.CATEGORY,scale.type);

      await this.saveSettings();

      await this.enableTdsParameter();
    } else {
      this.uiAlert.showMessage(
        'REFRACTOMETER.CONNECTION_NOT_ESTABLISHED',
        undefined,
        undefined,
        true,
      );
    }
  }

  private async enableTdsParameter() {
    await this.uiAlert.showLoadingSpinner();
    try {
      if (this.settings.manage_parameters.tds === false) {
        this.settings.manage_parameters.tds = true;
        await this.saveSettings();
      }

      const preps: Array<Preparation> =
        this.uiPreparationStorage.getAllEntries();
      if (preps.length > 0) {
        for (const prep of preps) {
          if (prep.manage_parameters.tds === false) {
            prep.manage_parameters.tds = true;
            await this.uiPreparationStorage.update(prep);
          }
        }
      }
    } catch (ex) {}

    await this.uiAlert.hideLoadingSpinner();
  }

  public async saveSettings() {
    await this.uiSettingsStorage.saveSettings(this.settings);
  }
}
