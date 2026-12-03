import { BluetoothTypes } from '../../../classes/devices/types';
import { KnownDeviceKind } from '../../../interfaces/settings/iKnownBluetoothDevice';
import { SETTINGS_PATH } from '../../../stores/settings/settings-registry';
import { DEVICE_LOGS } from '../../../stores/settings/settings-rules';

/** Where the devices group hangs in the profile tab. */
export const DEVICES_PATH = `${SETTINGS_PATH}/geraete`;

type DeviceLog = (typeof DEVICE_LOGS)[number];

export const DEVICE_LOG_OF_KIND: Readonly<Record<KnownDeviceKind, DeviceLog>> =
  {
    [BluetoothTypes.SCALE]: DEVICE_LOGS[0],
    [BluetoothTypes.PRESSURE]: DEVICE_LOGS[1],
    [BluetoothTypes.TEMPERATURE]: DEVICE_LOGS[2],
    [BluetoothTypes.TDS]: DEVICE_LOGS[3],
  };

/** The registry id of the connect row of each kind, the jump target. */
export const DEVICE_SETTING_ID: Readonly<Record<KnownDeviceKind, string>> = {
  [BluetoothTypes.SCALE]: 'devices.scale',
  [BluetoothTypes.PRESSURE]: 'devices.pressure',
  [BluetoothTypes.TEMPERATURE]: 'devices.temperature',
  [BluetoothTypes.TDS]: 'devices.refractometer',
};

/** The pages below the devices group, by their path segment. */
export type DevicePage =
  | 'waage'
  | 'drucksensor'
  | 'thermometer'
  | 'refraktometer'
  | 'bekannte-geraete'
  | 'live-graph';

export const DEVICE_PAGES: readonly DevicePage[] = [
  'waage',
  'drucksensor',
  'thermometer',
  'refraktometer',
  'bekannte-geraete',
  'live-graph',
];

export const DEVICE_PAGE_OF_KIND: Readonly<
  Record<KnownDeviceKind, DevicePage>
> = {
  [BluetoothTypes.SCALE]: 'waage',
  [BluetoothTypes.PRESSURE]: 'drucksensor',
  [BluetoothTypes.TEMPERATURE]: 'thermometer',
  [BluetoothTypes.TDS]: 'refraktometer',
};

export const DEVICE_KIND_TITLE: Readonly<Record<KnownDeviceKind, string>> = {
  [BluetoothTypes.SCALE]: 'DEVICES.KIND.SCALE',
  [BluetoothTypes.PRESSURE]: 'DEVICES.KIND.PRESSURE',
  [BluetoothTypes.TEMPERATURE]: 'DEVICES.KIND.TEMPERATURE',
  [BluetoothTypes.TDS]: 'DEVICES.KIND.REFRACTOMETER',
};

/** The state line of the live graph row: whether it fills the screen on start. */
export function liveGraphStateKey(settings: {
  readonly bluetooth_scale_maximize_on_start_timer: boolean;
}): string {
  return settings.bluetooth_scale_maximize_on_start_timer
    ? 'DEVICES.MAXIMIZE_ON'
    : 'DEVICES.MAXIMIZE_OFF';
}
