import { GaggimateParams } from '../../classes/preparationDevice/gaggimate/gaggimateDevice';
import { MeticulousParams } from '../../classes/preparationDevice/meticulous/meticulousDevice';
import { Move2Params } from '../../classes/preparationDevice/move2/move2Device';
import { SanremoYOUParams } from '../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { XeniaParams } from '../../classes/preparationDevice/xenia/xeniaDevice';
import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import { IConnectedPreparationDevice } from '../../interfaces/preparationDevices/iConnectedPreparationDevice';
import { DeepReadonly, jsonCopy } from '../core/read-only';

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

/** An address without the `http://` that the app adds; any other protocol is the user's and stays. */
export function shownAddress(url: string | undefined): string {
  return (url ?? '').replace(/^http:\/\//i, '');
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
  const copy = jsonCopy(device as IConnectedPreparationDevice);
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

type Connection = DeepReadonly<IConnectedPreparationDevice>;

/**
 * The change that takes back what turned `before` into `after`, for the
 * device as it is stored when it runs: only the fields and settings that
 * differ go back, so what was changed meanwhile stays.
 */
export function revertedConnection(
  before: Connection,
  after: Connection,
): (device: Connection) => IConnectedPreparationDevice {
  // Taken now: the devices may be changed after this.
  const { customParams: wasParams, ...was } = jsonCopy(before) as Params;
  const { customParams: nowParams, ...now } = jsonCopy(after) as Params;
  const revert = (target: Params, from: unknown, to: unknown): void => {
    const old = (from ?? {}) as Params;
    const changed = (to ?? {}) as Params;
    for (const key of new Set([...Object.keys(old), ...Object.keys(changed)])) {
      if (JSON.stringify(old[key]) === JSON.stringify(changed[key])) {
        continue;
      }
      if (key in old) {
        target[key] = jsonCopy(old[key]);
      } else {
        delete target[key];
      }
    }
  };
  return (device) => {
    const reverted = jsonCopy(device) as unknown as Params;
    const params = { ...((reverted.customParams ?? {}) as Params) };
    revert(reverted, was, now);
    revert(params, wasParams, nowParams);
    reverted.customParams = params;
    return reverted as unknown as IConnectedPreparationDevice;
  };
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
