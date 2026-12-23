import { BluetoothTypes } from '../../classes/devices/types';
import { Settings } from '../../classes/settings/settings';
import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { KnownDeviceKind } from '../../interfaces/settings/iKnownBluetoothDevice';
import { ISettings } from '../../interfaces/settings/iSettings';
import { TypePicture } from '../core/list-picture';
import { DeepReadonly, jsonCopy } from '../core/read-only';
import { preparationPicture } from '../preparations/preparation-rules';
import { activeId, deviceTitle, knownOfKind } from './known-device-rules';
import {
  readSetups,
  scaleTitle,
  setupsWithoutValues,
} from './scale-role-rules';
import { SettingsPatch } from './settings-rules';

/** The Bluetooth device kinds in the order the devices group lists them. */
export const DEVICE_KINDS: readonly KnownDeviceKind[] = [
  BluetoothTypes.SCALE,
  BluetoothTypes.PRESSURE,
  BluetoothTypes.TEMPERATURE,
  BluetoothTypes.TDS,
];

/** What the settings and the connection tell about the device of a kind. */
export type DeviceConnection = 'connected' | 'saved' | 'none';

export interface BluetoothDeviceRow {
  readonly kind: KnownDeviceKind;
  readonly connection: DeviceConnection;
  /**
   * The name the user knows the device in use by, '' for none; of two
   * scales the connected one, else the one for everything.
   */
  readonly name: string;
  /** How many are set up: two with two scales, else one or none. */
  readonly count: number;
}

export interface MachineRow {
  readonly preparationUuid: string;
  readonly preparationName: string;
  readonly type: PreparationDeviceType;
  /** The picture of the method, the photo of the machine where there is one. */
  readonly picture: TypePicture;
  /** The Move 2 talks Bluetooth, every other machine the local network. */
  readonly bluetooth: boolean;
}

export interface DevicesOverview {
  readonly bluetooth: readonly BluetoothDeviceRow[];
  readonly machines: readonly MachineRow[];
  readonly knownCount: number;
}

type Preparation = Pick<
  DeepReadonly<IPreparation>,
  'name' | 'type' | 'finished' | 'config' | 'connectedPreparationDevice'
>;

/** The device of a kind: connected, saved but not connected, or none set up. */
export function deviceConnection(
  settings: DeepReadonly<ISettings>,
  kind: KnownDeviceKind,
  connected: boolean,
): DeviceConnection {
  if (activeId(settings, kind) === '') {
    return 'none';
  }
  return connected ? 'connected' : 'saved';
}

/** The name of the device in use of a kind, '' when none is set up. */
export function activeDeviceName(
  settings: DeepReadonly<ISettings>,
  kind: KnownDeviceKind,
): string {
  if (activeId(settings, kind) === '') {
    return '';
  }
  // The device in use is listed first, also when the list lacks it.
  const [active] = knownOfKind(
    settings.known_bluetooth_devices ?? [],
    kind,
    settings,
  );
  return deviceTitle(active);
}

/** When the device in use of a kind last connected, in Unix seconds; 0 when not known. */
export function activeDeviceLastConnected(
  settings: DeepReadonly<ISettings>,
  kind: KnownDeviceKind,
): number {
  if (activeId(settings, kind) === '') {
    return 0;
  }
  const [active] = knownOfKind(
    settings.known_bluetooth_devices ?? [],
    kind,
    settings,
  );
  return active.last_connected;
}

/**
 * The devices group: the Bluetooth devices of the settings, the machines
 * connected to a method in use (they are connected there, as before) and how
 * many devices are known. A machine has no state here: the app only reaches
 * it from its method. `connectedId` is the id of the connected device of a
 * kind, '' for none.
 */
export function devicesOverview(
  settings: DeepReadonly<ISettings>,
  preparations: readonly Preparation[],
  connectedId: (kind: KnownDeviceKind) => string,
): DevicesOverview {
  return {
    bluetooth: DEVICE_KINDS.map((kind) => {
      const id = connectedId(kind);
      const setups =
        kind === BluetoothTypes.SCALE ? readSetups(settings) : undefined;
      const connectedSetup = setups?.find(
        (setup) => id !== '' && setup.id.toLowerCase() === id.toLowerCase(),
      );
      return {
        kind,
        connection: deviceConnection(settings, kind, id !== ''),
        name:
          setups && setups.length > 1 && connectedSetup
            ? scaleTitle(settings, connectedSetup.id)
            : activeDeviceName(settings, kind),
        count: setups?.length ?? (activeId(settings, kind) === '' ? 0 : 1),
      };
    }),
    machines: preparations
      .filter(
        (preparation) =>
          !preparation.finished &&
          preparation.connectedPreparationDevice?.type !== undefined &&
          preparation.connectedPreparationDevice.type !==
            PreparationDeviceType.NONE,
      )
      .map((preparation) => ({
        preparationUuid: preparation.config.uuid,
        preparationName: preparation.name,
        type: preparation.connectedPreparationDevice.type,
        picture: preparationPicture(preparation.type),
        bluetooth:
          preparation.connectedPreparationDevice.type ===
          PreparationDeviceType.MOVE2,
      })),
    knownCount: DEVICE_KINDS.reduce(
      (count, kind) =>
        count +
        knownOfKind(settings.known_bluetooth_devices ?? [], kind, settings)
          .length,
      0,
    ),
  };
}

/**
 * The fields "Reset to defaults" sets back per device: what its page sets.
 * Not the device in use, the known devices and the logs, and not the
 * maximising on timer start, which scale and pressure sensor share. The
 * anomaly and negative value filters cannot be changed in the app and stay.
 */
export const DEVICE_RESET_FIELDS = {
  [BluetoothTypes.SCALE]: [
    'bluetooth_scale_stay_connected',
    'bluetooth_scale_tare_on_brew',
    'bluetooth_scale_stop_timer_on_brew',
    'bluetooth_scale_reset_timer_on_brew',
    'bluetooth_scale_tare_on_start_timer',
    'bluetooth_scale_listening_threshold_active',
    'bluetooth_scale_listening_threshold_start',
    'bluetooth_scale_first_drip_threshold',
    'bluetooth_scale_espresso_stop_on_no_weight_change',
    'bluetooth_scale_espresso_stop_on_no_weight_change_min_flow',
    'bluetooth_scale_espresso_just_one_cup',
    'bluetooth_scale_ignore_weight_button_active',
    'bluetooth_command_delay',
    'bluetooth_scale_acaia_connection_mode',
    'acaia_heartbeat_command_delay',
  ],
  [BluetoothTypes.PRESSURE]: [
    'pressure_stay_connected',
    'pressure_threshold_active',
    'pressure_threshold_bar',
    'pressure_threshold_stop_shot_active',
    'pressure_threshold_stop_shot_bar',
    'graph_pressure',
  ],
  [BluetoothTypes.TEMPERATURE]: [
    'temperature_stay_connected',
    'temperature_threshold_active',
    'temperature_threshold_temp',
  ],
  [BluetoothTypes.TDS]: [
    'refractometer_stay_connected',
    'refractometer_auto_test',
    'refractometer_test_type',
    'refractometer_test_number',
  ],
} as const satisfies Record<KnownDeviceKind, readonly (keyof ISettings)[]>;

export interface DeviceReset {
  /** Sets the fields of the device to the defaults of a new installation. */
  readonly reset: SettingsPatch;
  /** Sets them back to what they are now. */
  readonly undo: SettingsPatch;
  /** How many fields differ from their default. */
  readonly changed: number;
}

/** Resetting the device settings of a kind, and taking it back. */
export function deviceReset(
  settings: DeepReadonly<ISettings>,
  kind: KnownDeviceKind,
  defaults: DeepReadonly<ISettings> = new Settings(),
): DeviceReset {
  const reset: Record<string, unknown> = {};
  const undo: Record<string, unknown> = {};
  let changed = 0;
  for (const field of DEVICE_RESET_FIELDS[kind]) {
    reset[field] = jsonCopy(defaults[field]);
    undo[field] = jsonCopy(settings[field]);
    if (JSON.stringify(settings[field]) !== JSON.stringify(defaults[field])) {
      changed++;
    }
  }
  // The values of each scale too; the scales keep their roles.
  const setups =
    kind === BluetoothTypes.SCALE
      ? setupsWithoutValues(settings.scale_setups)
      : undefined;
  if (setups) {
    reset.scale_setups = setups.setups;
    undo.scale_setups = jsonCopy(settings.scale_setups);
    changed += setups.changed;
  }
  return {
    reset,
    undo,
    changed,
  };
}

/**
 * The part of `undo` whose fields still hold what `reset` wrote: a value
 * changed again while "Undo" was offered is kept.
 */
export function undoUnchanged(
  undo: SettingsPatch,
  reset: SettingsPatch,
  settings: DeepReadonly<ISettings>,
): SettingsPatch {
  return Object.fromEntries(
    Object.entries(undo).filter(
      ([field]) =>
        JSON.stringify(settings[field as keyof ISettings]) ===
        JSON.stringify(reset[field]),
    ),
  );
}

/** A weight the scale page marks, e.g. the timer start. */
export interface WeightMark {
  readonly key: string;
  readonly grams: number;
}

export interface MarksReached {
  /** The keys of the marks the weight has reached and not left since. */
  readonly reached: ReadonlySet<string>;
  /** The marks reached with this weight, to be announced once. */
  readonly crossed: readonly WeightMark[];
}

/**
 * The marks `weight` reaches. A reached mark counts again only after the
 * weight fell below half of it, e.g. after taring, so the noise of a scale
 * around a mark does not announce it over and over.
 */
export function marksReached(
  weight: number,
  marks: readonly WeightMark[],
  before: ReadonlySet<string>,
): MarksReached {
  const reached = new Set<string>();
  const crossed: WeightMark[] = [];
  for (const mark of marks) {
    if (before.has(mark.key)) {
      if (weight >= mark.grams / 2) {
        reached.add(mark.key);
      }
    } else if (weight >= mark.grams) {
      reached.add(mark.key);
      crossed.push(mark);
    }
  }
  return { reached, crossed };
}
