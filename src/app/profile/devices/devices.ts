import { BluetoothTypes } from '../../../classes/devices/types';
import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { AppText } from '../../../interfaces/i18n/appText';
import { KnownDeviceKind } from '../../../interfaces/settings/iKnownBluetoothDevice';
import { DeviceConnection } from '../../../stores/settings/device-rules';
import {
  readSetups,
  ScaleSetupSettings,
} from '../../../stores/settings/scale-role-rules';
import { SETTINGS_PATH } from '../../../stores/settings/settings-registry';

/** Where the devices group hangs in the profile tab. */
export const DEVICES_PATH = `${SETTINGS_PATH}/geraete`;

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

/** The title of the list of two scales. */
export const SCALES_TITLE = 'DEVICES.KIND.SCALES';

/** The title of each page below the devices group, a translation key. */
const DEVICE_PAGE_TITLES: Readonly<Record<DevicePage, string>> = {
  waage: DEVICE_KIND_TITLE[BluetoothTypes.SCALE],
  'waage-1': DEVICE_KIND_TITLE[BluetoothTypes.SCALE],
  'waage-2': DEVICE_KIND_TITLE[BluetoothTypes.SCALE],
  drucksensor: DEVICE_KIND_TITLE[BluetoothTypes.PRESSURE],
  thermometer: DEVICE_KIND_TITLE[BluetoothTypes.TEMPERATURE],
  refraktometer: DEVICE_KIND_TITLE[BluetoothTypes.TDS],
  'bekannte-geraete': 'DEVICES.KNOWN',
  'live-graph': 'DEVICES.LIVE_GRAPH',
};

/** The sign of each kind. */
export const DEVICE_KIND_ICON: Readonly<Record<KnownDeviceKind, string>> = {
  [BluetoothTypes.SCALE]: 'beanconqueror-nodo-kitchen-scale',
  [BluetoothTypes.PRESSURE]: 'beanconqueror-nodo-gauge',
  [BluetoothTypes.TEMPERATURE]: 'beanconqueror-nodo-thermometer',
  [BluetoothTypes.TDS]: 'beanconqueror-nodo-pipette',
};

/** How a device that is set up stands, in a word. */
export const DEVICE_STATE_WORD: Readonly<
  Record<Exclude<DeviceConnection, 'none'>, string>
> = {
  connected: 'BLUETOOTH_DEVICE_CHOOSER.STATUS.CONNECTED',
  saved: 'BLUETOOTH_DEVICE_CHOOSER.STATUS.NOT_CONNECTED',
};

/** What stands below the name of a device: the end of its id, its battery once it told it. */
export function deviceDetails(
  text: AppText,
  short: string,
  battery: number | undefined,
): string[] {
  return battery === undefined
    ? [short]
    : [short, text('DEVICES.STATE.BATTERY', { percent: battery })];
}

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
 * reads) with the one scale or on the page of that scale. Undefined for every
 * other setting and while no scale is for everything; those stay where the
 * registry says.
 */
export function scaleSettingTarget(
  id: string,
  settings: ScaleSetupSettings,
): { page: DevicePage; control: string } | undefined {
  const control = SCALE_SETUP_CONTROLS[id];
  const setups = control ? readSetups(settings) : [];
  const index = setups.findIndex((setup) => setup.role === 'all');
  if (index < 0) {
    return undefined;
  }
  return {
    page: setups.length > 1 ? SCALE_SETUP_PAGES[index] : 'waage',
    control,
  };
}

/**
 * The page shown for `page`: a scale has one of its own only beside a second
 * one, e.g. not any more once that is forgotten.
 */
export function shownDevicePage(
  page: DevicePage,
  settings: ScaleSetupSettings,
): DevicePage {
  return SCALE_SETUP_PAGES.includes(page) && readSetups(settings).length < 2
    ? 'waage'
    : page;
}

/** The title of a page, a translation key; the page of two scales lists them. */
export function devicePageTitle(
  page: DevicePage,
  settings: ScaleSetupSettings,
): string {
  return page === 'waage' && readSetups(settings).length > 1
    ? SCALES_TITLE
    : DEVICE_PAGE_TITLES[page];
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
