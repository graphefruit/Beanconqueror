import { BluetoothTypes, ScaleType } from '../../classes/devices/types';
import type { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import type { KnownDeviceKind } from '../../interfaces/settings/iKnownBluetoothDevice';
import type { ISettings } from '../../interfaces/settings/iSettings';
import type { DeepReadonly } from '../core/read-only';
import type { ScaleSearch } from '../devices/device-state';
import { activeDeviceName } from '../settings/device-rules';
import {
  differentRoles,
  readSetups,
  scaleFor,
  scaleTitle,
  scaleTypeOf,
  setupOf,
} from '../settings/scale-role-rules';
import type { DeviceFacts, KnownDevice } from './device-standing-rules';

/**
 * The devices beside the machine that are set up for a brew, as pure functions of the
 * settings and of what is connected.
 */

export type DeviceSettings = DeepReadonly<ISettings>;

/** What a connected device tells of itself. */
interface Connected {
  readonly device_name?: string;
  /** Percent, where it tells that. */
  readonly battery?: number;
}

export interface ConnectedDevices {
  readonly scale: (Connected & ConnectedScale) | null;
  readonly pressureSensor: Connected | null;
  readonly thermometer: Connected | null;
  readonly refractometer: Connected | null;
  /** How the search for one of two scales stands. */
  readonly search?: ScaleSearch;
}

interface ConnectedScale {
  readonly device_id: string;
  readonly device_name: string;
  readonly supportsTaring: boolean;
}

export const NOTHING_CONNECTED: ConnectedDevices = {
  scale: null,
  pressureSensor: null,
  thermometer: null,
  refractometer: null,
};

export interface DevicesOfBrew extends Pick<
  DeviceFacts,
  'devices' | 'scaleSearch' | 'otherScale'
> {
  /** Its scale can be set to zero from the app, also while it is away. */
  readonly canTare: boolean;
}

type Device = Exclude<keyof ConnectedDevices, 'search'>;

const KINDS: readonly (readonly [Exclude<Device, 'scale'>, KnownDeviceKind])[] =
  [
    ['pressureSensor', BluetoothTypes.PRESSURE],
    ['thermometer', BluetoothTypes.TEMPERATURE],
    ['refractometer', BluetoothTypes.TDS],
  ];

/** Their buttons are the only way to set them to zero. */
const NOT_FROM_THE_APP: ReadonlySet<ScaleType> = new Set([
  ScaleType.SMARTCHEF,
  ScaleType.BLACKCOFFEE,
  ScaleType.DIYPYTHONCOFFEESCALE,
  ScaleType.DIYRUSTCOFFEESCALE,
]);

function knownDevice(name: string, connected: Connected | null): KnownDevice {
  return {
    name,
    connected: connected !== null,
    ...(connected?.battery !== undefined && { battery: connected.battery }),
  };
}

/** Of two scales the one that is connected or looked for, else that of the method. */
function scaleOfBrew(
  settings: DeviceSettings,
  style: PREPARATION_STYLE_TYPE | undefined,
  { scale, search }: ConnectedDevices,
): Pick<DevicesOfBrew, 'scaleSearch' | 'otherScale'> & { readonly id: string } {
  const setups = readSetups(settings);
  if (!differentRoles(setups)) {
    // The settings know one that has just connected a moment later.
    return { id: setups[0]?.id ?? scale?.device_id ?? '' };
  }
  const own =
    setupOf(setups, scale?.device_id ?? '') ??
    setupOf(setups, search?.id ?? '') ??
    scaleFor(style, setups) ??
    setups[0];
  const other = setups.find((setup) => setup !== own);
  return {
    id: own.id,
    ...(search && { scaleSearch: search.state }),
    ...(other && { otherScale: scaleTitle(settings, other.id) }),
  };
}

/** `style` is that of the method of the brew. */
export function devicesOfBrew(
  settings: DeviceSettings,
  style: PREPARATION_STYLE_TYPE | undefined,
  connected: ConnectedDevices,
): DevicesOfBrew {
  const { id, ...ofTwo } = scaleOfBrew(settings, style, connected);
  const beside = KINDS.map(
    ([device, kind]) =>
      [
        device,
        activeDeviceName(settings, kind) || connected[device]?.device_name,
      ] as const,
  )
    .filter(([, name]) => !!name)
    .map(([device, name]) => [device, knownDevice(name, connected[device])]);
  const { scale } = connected;
  return {
    devices: {
      ...(id && {
        scale: knownDevice(scaleTitle(settings, id, scale), scale),
      }),
      ...Object.fromEntries(beside),
    },
    ...ofTwo,
    canTare:
      id !== '' &&
      (scale?.supportsTaring ??
        !NOT_FROM_THE_APP.has(scaleTypeOf(settings, id))),
  };
}
