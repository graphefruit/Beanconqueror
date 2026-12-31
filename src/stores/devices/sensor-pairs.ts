import { inject, Service } from '@angular/core';

import { Platform } from '@ionic/angular';

import {
  BluetoothTypes,
  PressureType,
  TemperatureType,
} from '../../classes/devices/types';
import { storedOrReported } from '../../classes/storedOrReported';
import BLUETOOTH_TRACKING from '../../data/tracking/bluetoothTracking';
import { CoffeeBluetoothDevicesService } from '../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { SensorKind } from '../../services/coffeeBluetoothDevices/sensor-connections';
import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import { activeDeviceName } from '../settings/device-rules';
import {
  activeId,
  phonePlatform,
  sameDevice,
} from '../settings/known-device-rules';
import { SettingsCommands } from '../settings/settings-commands';
import { forgottenDevice, SettingsPatch } from '../settings/settings-rules';
import { SettingsStore } from '../settings/settings.store';

const { PRESSURE, TEMPERATURE } = BluetoothTypes;

/** A device the user has just connected; `title` is how the search shows it. */
export interface PairedSensor {
  readonly id: string;
  readonly type: string;
  readonly name?: string;
  readonly title: string;
}

/** What became of a device picked as a pressure sensor that has none. */
export type WithoutPressure =
  'thermometer-set-up' | 'thermometer-already' | 'no-pressure';

function inUse(kind: SensorKind, id: string, type: string): SettingsPatch {
  return (
    kind === PRESSURE
      ? { pressure_id: id, pressure_type: type }
      : { temperature_id: id, temperature_type: type }
  ) as SettingsPatch;
}

/**
 * Sets up a device that can be a pressure sensor and a thermometer as the
 * second of them too, without another search. aborting `signal` ends it unseen.
 */
@Service()
export class SensorPairs {
  private readonly bluetooth = inject(CoffeeBluetoothDevicesService);
  private readonly settings = inject(SettingsStore).settings;
  private readonly commands = inject(SettingsCommands);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly platform = inject(Platform);

  /** Asks whether a device connected as `kind` is to be used as the other kind too. */
  public async offerOther(
    kind: BluetoothTypes,
    device: PairedSensor,
    signal: AbortSignal,
  ): Promise<void> {
    if (kind !== PRESSURE && kind !== TEMPERATURE) {
      return;
    }
    const other = kind === PRESSURE ? TEMPERATURE : PRESSURE;
    if (
      this.isInUse(other, device.id) ||
      !(await this.canAlsoBe(other, device, signal)) ||
      signal.aborted
    ) {
      return;
    }
    const question =
      other === PRESSURE ? 'SENSOR_PAIR.PRESSURE' : 'SENSOR_PAIR.TEMPERATURE';
    if (
      (await this.agreed(question, other, device)) &&
      !(await this.setUp(other, device, signal)) &&
      !signal.aborted
    ) {
      await this.failed(question);
    }
  }

  /**
   * For a device picked as a pressure sensor that turned out to have none. It
   * has to be connected still: the thermometer takes its connection over.
   */
  public async useAsThermometer(
    device: PairedSensor,
    signal: AbortSignal,
  ): Promise<WithoutPressure> {
    if (this.isInUse(TEMPERATURE, device.id)) {
      return 'thermometer-already';
    }
    const wanted =
      activeId(this.settings(), TEMPERATURE) === '' ||
      (await this.agreed('SENSOR_PAIR.NO_PRESSURE', TEMPERATURE, device));
    if (!wanted || signal.aborted) {
      return 'no-pressure';
    }
    if (await this.setUp(TEMPERATURE, device, signal)) {
      return 'thermometer-set-up';
    }
    if (!signal.aborted) {
      await this.failed('SENSOR_PAIR.TEMPERATURE');
    }
    return 'no-pressure';
  }

  /** Asks the device again as long as it does not answer and the user wants to. */
  private async canAlsoBe(
    kind: SensorKind,
    device: PairedSensor,
    signal: AbortSignal,
  ): Promise<boolean> {
    for (;;) {
      const answer = await this.bluetooth.canAlsoBe(kind, device.id);
      if (answer !== 'model-unread') {
        return answer;
      }
      if (
        signal.aborted ||
        (await this.uiAlert.showConfirm(
          'SENSOR_PAIR.MODEL_UNREAD',
          undefined,
          true,
          { name: device.title },
        )) !== 'YES'
      ) {
        return false;
      }
    }
  }

  private failed(question: string): Promise<void> {
    return this.uiAlert.showMessage(question + '_FAILED', '', '', true);
  }

  private isInUse(kind: SensorKind, id: string): boolean {
    return sameDevice(
      { kind, id: activeId(this.settings(), kind) },
      { kind, id },
    );
  }

  /** Names the device that would be replaced, if there is one. */
  private async agreed(
    question: string,
    kind: SensorKind,
    device: PairedSensor,
  ): Promise<boolean> {
    const other = activeDeviceName(this.settings(), kind);
    const answer = await this.uiAlert.showConfirm(
      other ? question + '_INSTEAD' : question,
      undefined,
      true,
      { name: device.title, other },
    );
    return answer === 'YES';
  }

  /** The device replaced comes back when the new one cannot be connected. */
  private async setUp(
    kind: SensorKind,
    device: PairedSensor,
    signal: AbortSignal,
  ): Promise<boolean> {
    const settings = this.settings();
    const oldId = activeId(settings, kind);
    const oldType =
      (kind === PRESSURE
        ? settings.pressure_type
        : settings.temperature_type) ?? '';
    if (oldId !== '') {
      // Forgotten first, which ends its reconnecting.
      if (!(await this.change(forgottenDevice(kind)))) {
        return false;
      }
      await this.disconnect(kind, oldId);
    }
    const result = signal.aborted
      ? 'failed'
      : await this.bluetooth.connectPickedDevice(
          kind,
          device.type,
          device.id,
          undefined,
          signal,
        );
    if (result === 'connected' && !signal.aborted) {
      this.uiAnalytics.trackEvent(
        BLUETOOTH_TRACKING.TITLE,
        kind === PRESSURE
          ? BLUETOOTH_TRACKING.ACTIONS.PRESSURE_CONNECTED
          : BLUETOOTH_TRACKING.ACTIONS.TEMPERATURE_CONNECTED,
        device.type,
      );
      if (await this.store(kind, device)) {
        return true;
      }
    }
    if (activeId(this.settings(), kind) !== '') {
      // Another device was chosen meanwhile, which stays.
      await this.bluetooth.disconnectById(device.id, kind);
      return false;
    }
    await this.disconnect(kind, device.id);
    if (oldId !== '' && (await this.change(inUse(kind, oldId, oldType)))) {
      // As at the start of the app: without an end, it may be switched off now.
      void (kind === PRESSURE
        ? this.bluetooth.autoConnectPressureDevice(
            oldType as PressureType,
            oldId,
          )
        : this.bluetooth.autoConnectTemperatureDevice(
            oldType as TemperatureType,
            oldId,
          ));
    }
    return false;
  }

  private store(kind: SensorKind, device: PairedSensor): Promise<boolean> {
    return storedOrReported(this.uiAlert, () =>
      this.commands.connected(
        inUse(kind, device.id, device.type),
        {
          kind,
          type: device.type,
          id: device.id,
          name: device.name ?? '',
          platform: phonePlatform(this.platform),
        },
        Math.floor(Date.now() / 1000),
      ),
    );
  }

  private change(patch: SettingsPatch): Promise<boolean> {
    return storedOrReported(this.uiAlert, () => this.commands.change(patch));
  }

  private disconnect(kind: SensorKind, id: string): Promise<boolean> {
    return kind === PRESSURE
      ? this.bluetooth.disconnectPressureDevice(id, false)
      : this.bluetooth.disconnectTemperatureDevice(id, false);
  }
}
