import { BluetoothTypes } from '../../../classes/devices/types';
import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { KnownDeviceKind } from '../../../interfaces/settings/iKnownBluetoothDevice';
import {
  readSetups,
  ScaleSetupSettings,
  scaleTitle,
} from '../../../stores/settings/scale-role-rules';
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
  | 'waage-1'
  | 'waage-2'
  | 'drucksensor'
  | 'thermometer'
  | 'refraktometer'
  | 'bekannte-geraete'
  | 'live-graph';

export const DEVICE_PAGES: readonly DevicePage[] = [
  'waage',
  'waage-1',
  'waage-2',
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

/** The icon at the start of the row of each kind in the overview. */
export const DEVICE_KIND_ICON: Readonly<Record<KnownDeviceKind, string>> = {
  [BluetoothTypes.SCALE]: 'beanconqueror-scale-outline',
  [BluetoothTypes.PRESSURE]: 'beanconqueror-pressure',
  [BluetoothTypes.TEMPERATURE]: 'thermometer-outline',
  [BluetoothTypes.TDS]: 'beanconqueror-refractometer-outline',
};

/** The page of each of two scales, in the order they are set up. */
export const SCALE_SETUP_PAGES: readonly DevicePage[] = ['waage-1', 'waage-2'];

/** The settings that are values of the scale for everything, by their control on its page. */
const SCALE_SETUP_CONTROLS: Readonly<Record<string, string>> = {
  'scale.stayConnected': 'scale.setup.stayConnected',
  'scale.commandDelay': 'scale.setup.commandDelay',
  'scale.acaiaConnectionMode': 'scale.setup.acaiaConnectionMode',
  'scale.acaiaHeartbeat': 'scale.setup.acaiaHeartbeat',
};

/**
 * Where a search hit for setting `id` opens once a scale is set up: a value
 * of the scale for everything (stored in the global settings the search
 * reads) on the page of that scale. Undefined for every other setting and
 * while no scale is for everything; those stay where the registry says.
 */
export function scaleSettingTarget(
  id: string,
  settings: ScaleSetupSettings,
): { page: DevicePage; control: string } | undefined {
  const control = SCALE_SETUP_CONTROLS[id];
  const index = control
    ? readSetups(settings).findIndex((setup) => setup.role === 'all')
    : -1;
  return index < 0 ? undefined : { page: SCALE_SETUP_PAGES[index], control };
}

/** The title of a page: a translation key, for a page of one scale its name. */
export function devicePageTitle(
  page: DevicePage,
  settings: ScaleSetupSettings,
  titles: Readonly<Record<DevicePage, string>>,
): string {
  const index = SCALE_SETUP_PAGES.indexOf(page);
  const setup = index < 0 ? undefined : readSetups(settings)[index];
  return setup ? scaleTitle(settings, setup.id) : titles[page];
}

/** The state line of the live graph row: whether it fills the screen on start. */
export function liveGraphStateKey(settings: {
  readonly bluetooth_scale_maximize_on_start_timer: boolean;
}): string {
  return settings.bluetooth_scale_maximize_on_start_timer
    ? 'DEVICES.MAXIMIZE_ON'
    : 'DEVICES.MAXIMIZE_OFF';
}

/** The name of each kind of machine. */
export const MACHINE_TYPE_KEYS: Readonly<
  Record<PreparationDeviceType, string>
> = {
  [PreparationDeviceType.NONE]: 'PREPARATION_DEVICE.TYPE.NONE',
  [PreparationDeviceType.XENIA]: 'PREPARATION_DEVICE.TYPE.XENIA',
  [PreparationDeviceType.METICULOUS]: 'PREPARATION_DEVICE.TYPE.METICULOUS',
  [PreparationDeviceType.SANREMO_YOU]: 'PREPARATION_DEVICE.TYPE.SANREMO_YOU',
  [PreparationDeviceType.GAGGIUINO]: 'PREPARATION_DEVICE.TYPE.GAGGIUINO',
  [PreparationDeviceType.MOVE2]: 'PREPARATION_DEVICE.TYPE.MOVE2',
  [PreparationDeviceType.GAGGIMATE]: 'PREPARATION_DEVICE.TYPE.GAGGIMATE',
};
