import { PreparationDeviceType } from '../../classes/preparationDevice';
import { GaggimateParams } from '../../classes/preparationDevice/gaggimate/gaggimateDevice';
import { MeticulousParams } from '../../classes/preparationDevice/meticulous/meticulousDevice';
import { Move2Params } from '../../classes/preparationDevice/move2/move2Device';
import { SanremoYOUParams } from '../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { XeniaParams } from '../../classes/preparationDevice/xenia/xeniaDevice';
import { IConnectedPreparationDevice } from '../../interfaces/preparationDevices/iConnectedPreparationDevice';
import { ISettings } from '../../interfaces/settings/iSettings';
import { DeepReadonly } from '../core/read-only';

/** Rules about the device connected to a preparation method, as pure functions. */

interface Params {
  apiVersion?: unknown;
  residualLagTime?: unknown;
  latestShotsToImport?: unknown;
  [key: string]: unknown;
}

/** The settings a new device starts with; none for a device without any. */
export function deviceParams(type: PreparationDeviceType): Params {
  switch (type) {
    case PreparationDeviceType.METICULOUS:
      return { ...new MeticulousParams() };
    case PreparationDeviceType.XENIA:
      return { ...new XeniaParams() };
    case PreparationDeviceType.SANREMO_YOU:
      return { ...new SanremoYOUParams() };
    case PreparationDeviceType.MOVE2:
      return { ...new Move2Params() };
    case PreparationDeviceType.GAGGIMATE:
      return { ...new GaggimateParams() };
    default:
      return {};
  }
}

/** The method types that are a machine of their own, with their device. */
const MACHINES: Readonly<Record<string, PreparationDeviceType>> = {
  METICULOUS: PreparationDeviceType.METICULOUS,
  XENIA: PreparationDeviceType.XENIA,
  SANREMO_YOU: PreparationDeviceType.SANREMO_YOU,
  MOVE2: PreparationDeviceType.MOVE2,
  GAGGIMATE: PreparationDeviceType.GAGGIMATE,
};

/**
 * The connection the dialog starts with: a method that is a machine and has
 * no device yet is offered its own machine, which is stored with the first
 * change. Any other connection stays as it is.
 */
export function initialConnection(
  preparationType: string,
  device: DeepReadonly<IConnectedPreparationDevice>,
): IConnectedPreparationDevice {
  const copy = JSON.parse(
    JSON.stringify(device),
  ) as IConnectedPreparationDevice;
  const machine = MACHINES[preparationType];
  if (copy.type === PreparationDeviceType.NONE && machine !== undefined) {
    copy.type = machine;
    copy.customParams = deviceParams(machine);
  }
  return copy;
}

/**
 * An address as the machines take it: trimmed, `http://` when no protocol
 * is given, no trailing slash. Empty for none or a protocol alone.
 */
export function normalizeDeviceUrl(inputUrl: string | undefined): string {
  if (!inputUrl) {
    return '';
  }
  let url = inputUrl.trim();
  // Before the protocol is prepended, else 'http:/' would become 'http://http:'.
  if (/^(https?|wss?):\/*$/i.test(url)) {
    return '';
  }
  if (!/^(https?|wss?):\/\//i.test(url)) {
    url = `http://${url}`;
  }
  return url.replace(/\/+$/, '');
}

function unset(value: unknown): boolean {
  return value === undefined || value === 0;
}

/**
 * The connection with its address completed and the settings a device needs
 * filled in where they are missing.
 */
export function completedConnection(
  device: DeepReadonly<IConnectedPreparationDevice>,
): IConnectedPreparationDevice {
  const copy = JSON.parse(
    JSON.stringify(device),
  ) as IConnectedPreparationDevice;
  const params = (copy.customParams ?? {}) as Params;
  copy.customParams = params;
  if (copy.url) {
    copy.url = copy.url.trim();
  }
  switch (copy.type) {
    case PreparationDeviceType.XENIA:
      copy.url =
        copy.url === '' ? 'http://xenia.local' : normalizeDeviceUrl(copy.url);
      if (params.apiVersion === undefined) {
        params.apiVersion = 'V2';
      }
      if (unset(params.residualLagTime)) {
        params.residualLagTime = 1.35;
      }
      break;
    case PreparationDeviceType.METICULOUS:
    case PreparationDeviceType.SANREMO_YOU:
    case PreparationDeviceType.GAGGIUINO:
      copy.url = normalizeDeviceUrl(copy.url);
      break;
    case PreparationDeviceType.MOVE2:
      if (unset(params.residualLagTime)) {
        params.residualLagTime = 0.5;
      }
      break;
    case PreparationDeviceType.GAGGIMATE:
      copy.url = normalizeDeviceUrl(copy.url);
      if (unset(params.latestShotsToImport)) {
        params.latestShotsToImport = 1;
      }
      break;
    default:
      break;
  }
  return copy;
}

/**
 * A machine needs the scale to stay connected and to stop the shot on its
 * own, and the screen to stay on; a connection to one turns them on.
 */
export function turnOnMachineSettings(
  settings: Pick<
    ISettings,
    | 'bluetooth_scale_espresso_stop_on_no_weight_change'
    | 'bluetooth_scale_stay_connected'
    | 'wake_lock'
  >,
): void {
  settings.bluetooth_scale_espresso_stop_on_no_weight_change = true;
  settings.bluetooth_scale_stay_connected = true;
  settings.wake_lock = true;
}

/** Whether the menu of a method has a section to switch its machine on and off. */
export function switchesMachinePower(
  device:
    | Pick<DeepReadonly<IConnectedPreparationDevice>, 'type' | 'customParams'>
    | undefined,
): boolean {
  switch (device?.type) {
    case PreparationDeviceType.SANREMO_YOU:
      return true;
    case PreparationDeviceType.XENIA:
      // The first Xenia API has no power control; the switches would do nothing.
      return device.customParams?.apiVersion !== 'V1';
    default:
      return false;
  }
}

/** The state of the machine as its menu learns it: asked when the menu opens. */
export type MachinePower = 'checking' | 'on' | 'off' | 'offline';

const MACHINE_POWER_STATUS = {
  checking: 'MACHINE_POWER_CHECKING',
  on: 'MACHINE_IS_ON',
  off: 'MACHINE_IS_OFF',
  offline: 'MACHINE_OFFLINE',
} as const;

/**
 * The switch the menu offers for the state of the machine, and the state it
 * tells. Only the switch that changes the state is offered; while the state is
 * not known, or the machine does not answer, none is, so a user does not guess.
 */
export function machinePowerMenu(power: MachinePower): {
  switchOn: boolean;
  switchOff: boolean;
  status: (typeof MACHINE_POWER_STATUS)[MachinePower];
} {
  return {
    switchOn: power === 'off',
    switchOff: power === 'on',
    status: MACHINE_POWER_STATUS[power],
  };
}

/** The state a Xenia reports in its overview; anything else is no answer. */
export function xeniaPower(overview: unknown): 'on' | 'off' | 'offline' {
  const status = (overview as { MA_STATUS?: unknown } | null | undefined)
    ?.MA_STATUS;
  if (typeof status !== 'number') {
    return 'offline';
  }
  // Only 0 is off; any other state, such as a running script (3), is on.
  return status === 0 ? 'off' : 'on';
}
