import { inject } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { BluetoothTypes } from '../../classes/devices';
import { Logger } from '../../classes/devices/common/logger';
import { IKnownBluetoothDevice } from '../../interfaces/settings/iKnownBluetoothDevice';
import { IScaleSetup } from '../../interfaces/settings/iScaleSetup';
import { ISettings } from '../../interfaces/settings/iSettings';
import { BluetoothDeviceChooserPopoverComponent } from '../../popover/bluetooth-device-chooser-popover/bluetooth-device-chooser-popover.component';
import { CoffeeBluetoothDevicesService } from '../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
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
  readSetups,
  setupOf,
  withoutScaleSetup,
} from '../../stores/settings/scale-role-rules';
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
  connected(bluetooth: CoffeeBluetoothDevicesService): unknown;
  disconnect(
    bluetooth: CoffeeBluetoothDevicesService,
    id: string,
  ): Promise<boolean>;
}

const DEVICES: Record<DeviceType, Device> = {
  [BluetoothTypes.SCALE]: {
    id: 'scale_id',
    connected: (bluetooth) => bluetooth.getScale(),
    disconnect: (bluetooth, id) => bluetooth.disconnect(id),
  },
  [BluetoothTypes.PRESSURE]: {
    id: 'pressure_id',
    connected: (bluetooth) => bluetooth.getPressureDevice(),
    disconnect: (bluetooth, id) => bluetooth.disconnectPressureDevice(id),
  },
  [BluetoothTypes.TEMPERATURE]: {
    id: 'temperature_id',
    connected: (bluetooth) => bluetooth.getTemperatureDevice(),
    disconnect: (bluetooth, id) => bluetooth.disconnectTemperatureDevice(id),
  },
  [BluetoothTypes.TDS]: {
    id: 'refractometer_id',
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

  /** `disconnect` for one of two scales; it gives up its role (see withoutScaleSetup). */
  public disconnectScale(id: string): Promise<boolean> {
    return this.leave(BluetoothTypes.SCALE, {}, id);
  }

  /** What a scale role change or forgetting may change, to undo it. */
  public scaleState(): SettingsPatch {
    const settings = this.editor.settings();
    return {
      scale_setups: Array.isArray(settings.scale_setups)
        ? (settings.scale_setups as IScaleSetup[])
        : undefined,
      scale_id: settings.scale_id,
      scale_type: settings.scale_type,
    };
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
    const inUse =
      (active !== '' && sameDevice(device, { kind: type, id: active })) ||
      (type === BluetoothTypes.SCALE && !!setupOf(readSetups(settings), id));
    return inUse ? this.leave(type, removed, id) : this.editor.change(removed);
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

  /** Lists a forgotten device again, as it was stored, with the scale roles of before (`scaleState`). */
  public restore(
    entry: IKnownBluetoothDevice,
    scales: SettingsPatch = {},
  ): Promise<boolean> {
    return this.editor.change({
      ...scales,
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

  /**
   * `disconnect`, storing `patch` with the forgotten device. A scale with a
   * role gives it up; with two scales the one left over is for everything
   * and the scale in use follows the roles.
   */
  private async leave(
    type: DeviceType,
    patch: SettingsPatch,
    deviceId?: string,
  ): Promise<boolean> {
    const device = DEVICES[type];
    const settings = this.editor.settings();
    const id = deviceId ?? (settings[device.id] as string);
    let disconnected = true;
    const connected = this.isConnected(type, id);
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
      ...this.forgotten(type, id),
      ...patch,
    });
    if (id !== '' && !connected) {
      await this.bluetooth.disconnectById(id);
    }
    return stored;
  }

  /** With two scales the one left may not be the connected one. */
  private isConnected(type: DeviceType, id: string): boolean {
    const connected = DEVICES[type].connected(this.bluetooth);
    if (!connected || type !== BluetoothTypes.SCALE) {
      return !!connected;
    }
    const scaleId = this.bluetooth.getScale()?.device_id;
    return (
      !scaleId || sameDevice({ kind: type, id: scaleId }, { kind: type, id })
    );
  }

  private forgotten(type: DeviceType, id: string): SettingsPatch {
    const settings = this.editor.settings();
    if (type === BluetoothTypes.SCALE && Array.isArray(settings.scale_setups)) {
      return withoutScaleSetup(settings, id).patch;
    }
    return forgottenDevice(type);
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
