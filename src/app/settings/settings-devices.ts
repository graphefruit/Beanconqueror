import { inject } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { AppEvent } from '../../classes/appEvent/appEvent';
import { BluetoothTypes } from '../../classes/devices';
import { Logger } from '../../classes/devices/common/logger';
import { AppEventType } from '../../enums/appEvent/appEvent';
import { ISettings } from '../../interfaces/settings/iSettings';
import { BluetoothDeviceChooserPopoverComponent } from '../../popover/bluetooth-device-chooser-popover/bluetooth-device-chooser-popover.component';
import { CoffeeBluetoothDevicesService } from '../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { EventQueueService } from '../../services/queueService/queue-service.service';
import {
  forgottenDevice,
  isDeviceLogWanted,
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
 * device sections of the settings page. Built in their injection context.
 */
export class SettingsDevices {
  private readonly modalCtrl = inject(ModalController);
  private readonly bluetooth = inject(CoffeeBluetoothDevicesService);
  private readonly eventQueue = inject(EventQueueService);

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

  /** A device that cannot be disconnected is still forgotten. */
  public async disconnect(type: DeviceType): Promise<void> {
    const device = DEVICES[type];
    this.eventQueue.dispatch(new AppEvent(device.disconnecting, undefined));
    const id = this.editor.settings()[device.id] as string;
    let disconnected = true;
    if (id !== '' && device.connected(this.bluetooth)) {
      disconnected = await device.disconnect(this.bluetooth, id);
    }
    if (disconnected) {
      await this.editor.change(forgottenDevice(type));
    }
  }

  public async changeLog(patch: SettingsPatch): Promise<void> {
    await this.editor.change(patch);
    if (isDeviceLogWanted(this.editor.settings())) {
      Logger.enableLog();
    } else {
      Logger.disableLog();
    }
  }
}
