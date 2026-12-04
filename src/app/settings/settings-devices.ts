import { inject } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { AppEvent } from '../../classes/appEvent/appEvent';
import { BluetoothTypes } from '../../classes/devices';
import { Logger } from '../../classes/devices/common/logger';
import { AppEventType } from '../../enums/appEvent/appEvent';
import { IKnownBluetoothDevice } from '../../interfaces/settings/iKnownBluetoothDevice';
import { ISettings } from '../../interfaces/settings/iSettings';
import { BluetoothDeviceChooserPopoverComponent } from '../../popover/bluetooth-device-chooser-popover/bluetooth-device-chooser-popover.component';
import { CoffeeBluetoothDevicesService } from '../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { EventQueueService } from '../../services/queueService/queue-service.service';
import { UIAlert } from '../../services/uiAlert';
import { UILog } from '../../services/uiLog';
import {
  activeId,
  knownOfKind,
  sameDevice,
  withLabel,
  withoutDevice,
} from '../../stores/settings/known-device-rules';
import {
  forgottenDevice,
  SettingsPatch,
} from '../../stores/settings/settings-rules';
import { SettingsEditor } from './settings-editor';

type DeviceType =
  | BluetoothTypes.SCALE
  | BluetoothTypes.PRESSURE
  | BluetoothTypes.TEMPERATURE
  | BluetoothTypes.TDS;

interface Device {
  readonly id: keyof ISettings;
  readonly disconnecting: AppEventType;
  connected(bluetooth: CoffeeBluetoothDevicesService): unknown;
  disconnect(
    bluetooth: CoffeeBluetoothDevicesService,
    id: string,
  ): Promise<boolean>;
}

const DEVICES: Record<DeviceType, Device> = {
  [BluetoothTypes.SCALE]: {
    id: 'scale_id',
    disconnecting: AppEventType.BLUETOOTH_SCALE_DISCONNECT,
    connected: (bluetooth) => bluetooth.getScale(),
    disconnect: (bluetooth, id) => bluetooth.disconnect(id),
  },
  [BluetoothTypes.PRESSURE]: {
    id: 'pressure_id',
    disconnecting: AppEventType.BLUETOOTH_PRESSURE_DEVICE_DISCONNECT,
    connected: (bluetooth) => bluetooth.getPressureDevice(),
    disconnect: (bluetooth, id) => bluetooth.disconnectPressureDevice(id),
  },
  [BluetoothTypes.TEMPERATURE]: {
    id: 'temperature_id',
    disconnecting: AppEventType.BLUETOOTH_TEMPERATURE_DEVICE_DISCONNECT,
    connected: (bluetooth) => bluetooth.getTemperatureDevice(),
    disconnect: (bluetooth, id) => bluetooth.disconnectTemperatureDevice(id),
  },
  [BluetoothTypes.TDS]: {
    id: 'refractometer_id',
    disconnecting: AppEventType.BLUETOOTH_REFRACTOMETER_DEVICE_DISCONNECT,
    connected: (bluetooth) => bluetooth.getRefractometerDevice(),
    disconnect: (bluetooth, id) => bluetooth.disconnectRefractometerDevice(id),
  },
};

/**
 * Connecting, disconnecting and the log of the Bluetooth devices, for the
 * device sections of the settings page and the device menu. Built in their
 * injection context.
 */
export class SettingsDevices {
  private readonly modalCtrl = inject(ModalController);
  private readonly bluetooth = inject(CoffeeBluetoothDevicesService);
  private readonly eventQueue = inject(EventQueueService);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiLog = inject(UILog);

  public constructor(private readonly editor: SettingsEditor) {}

  /** The chooser connects the device and stores it. */
  public async connect(type: DeviceType): Promise<void> {
    const modal = await this.modalCtrl.create({
      component: BluetoothDeviceChooserPopoverComponent,
      id: BluetoothDeviceChooserPopoverComponent.POPOVER_ID,
      componentProps: { bluetoothTypeSearch: type },
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  /**
   * A device that is not connected is forgotten at once; a connected one
   * only once it was disconnected, else the user is told and it is kept.
   * A forgotten device is still disconnected by its id, which stops a native
   * connecting that waits for it (forgetting first ends the reconnect chain).
   */
  public disconnect(type: DeviceType): Promise<boolean> {
    return this.leave(type, {});
  }

  /**
   * Removes a known device from the list. The device in use is disconnected
   * and forgotten as with `disconnect`; when that fails, it stays listed.
   * Resolves whether it was removed.
   */
  public forget(type: DeviceType, id: string): Promise<boolean> {
    const settings = this.editor.settings();
    const device = { kind: type, id };
    const removed: SettingsPatch = {
      known_bluetooth_devices: withoutDevice(
        settings.known_bluetooth_devices ?? [],
        device,
      ) as IKnownBluetoothDevice[],
    };
    const active = activeId(settings, type);
    return active !== '' && sameDevice(device, { kind: type, id: active })
      ? this.leave(type, removed)
      : this.editor.change(removed);
  }

  /**
   * The entry of a known device as listed, e.g. to restore it after `forget`;
   * also the device in use taken over from older settings, not yet stored.
   */
  public known(
    type: DeviceType,
    id: string,
  ): IKnownBluetoothDevice | undefined {
    const settings = this.editor.settings();
    return knownOfKind(
      settings.known_bluetooth_devices ?? [],
      type,
      settings,
    ).find((entry) => sameDevice(entry, { kind: type, id }));
  }

  /** Lists a forgotten device again, as it was stored. */
  public restore(entry: IKnownBluetoothDevice): Promise<boolean> {
    return this.editor.change({
      known_bluetooth_devices: [
        ...withoutDevice(
          this.editor.settings().known_bluetooth_devices ?? [],
          entry,
        ),
        entry,
      ] as IKnownBluetoothDevice[],
    });
  }

  /** Stores the user's name of a known device; blank removes it. */
  public rename(type: DeviceType, id: string, label: string): Promise<boolean> {
    return this.editor.change({
      known_bluetooth_devices: withLabel(
        this.editor.settings().known_bluetooth_devices ?? [],
        { kind: type, id },
        label,
      ) as IKnownBluetoothDevice[],
    });
  }

  /** `disconnect`, storing `patch` with the forgotten device. */
  private async leave(
    type: DeviceType,
    patch: SettingsPatch,
  ): Promise<boolean> {
    const device = DEVICES[type];
    this.eventQueue.dispatch(new AppEvent(device.disconnecting, undefined));
    const id = this.editor.settings()[device.id] as string;
    let disconnected = true;
    const connected = !!device.connected(this.bluetooth);
    if (id !== '' && connected) {
      disconnected = await device
        .disconnect(this.bluetooth, id)
        .catch((error: unknown) => {
          this.uiLog.error('Bluetooth disconnect failed', error);
          return false;
        });
    }
    if (!disconnected) {
      await this.uiAlert.showMessage(
        'BLUETOOTH_DISCONNECT_FAILED',
        undefined,
        undefined,
        true,
      );
      return false;
    }
    const stored = await this.editor.change({
      ...forgottenDevice(type),
      ...patch,
    });
    if (id !== '' && !connected) {
      await this.bluetooth.disconnectById(id);
    }
    return stored;
  }

  /** Switches the Bluetooth log; logging follows what was stored. */
  public async switchLog(on: boolean): Promise<void> {
    await this.editor.change({ bluetooth_log: on });
    if (this.editor.settings().bluetooth_log) {
      Logger.enableLog();
    } else {
      Logger.disableLog();
    }
  }
}
