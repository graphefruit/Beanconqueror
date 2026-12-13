import type { IBrewByWeight } from '../../classes/brew/brewFlow';
import { PreparationDeviceType } from '../../classes/preparationDevice';
import { IConnectedPreparationDevice } from '../../interfaces/preparationDevices/iConnectedPreparationDevice';
import { ISettings } from '../../interfaces/settings/iSettings';
import { numberText } from '../core/number-text';
import { DeepReadonly } from '../core/read-only';
import { lagShots, lagState, LagSummary } from './lag-rules';
import {
  completedConnection,
  deviceParams,
  MachinePower,
  normalizeDeviceUrl,
} from './preparation-device-rules';
import type { MachineLink } from './preparation-type-rules';
import {
  NEW_STOP_START,
  STOP_START_PARAM,
  StopMode,
  stopModes,
  StopProgram,
  stopWeight,
  stopWeightParam,
  XENIA_BREW_BY_WEIGHT_PARAM,
} from './stop-weight-rules';

/**
 * Rules of the machine of a method: connecting it, its page and its lag, as
 * pure functions. How the lag is learned stays with the brew; this only reads
 * and sets the stored values.
 */

type Connection = DeepReadonly<IConnectedPreparationDevice>;
type Params = Record<string, unknown>;

/** The machines in the order the wizard offers them (concept K9 V3, frame 10). */
const MACHINES: readonly PreparationDeviceType[] = [
  PreparationDeviceType.SANREMO_YOU,
  PreparationDeviceType.MOVE2,
  PreparationDeviceType.METICULOUS,
  PreparationDeviceType.XENIA,
  PreparationDeviceType.GAGGIUINO,
  PreparationDeviceType.GAGGIMATE,
];

/** How the app reaches each machine; as the type grid names it. */
const LINKS: Record<string, MachineLink> = {
  [PreparationDeviceType.SANREMO_YOU]: 'wifi',
  [PreparationDeviceType.MOVE2]: 'bluetooth',
  [PreparationDeviceType.METICULOUS]: 'wifi',
  [PreparationDeviceType.XENIA]: 'wifi',
  [PreparationDeviceType.GAGGIUINO]: 'import',
  [PreparationDeviceType.GAGGIMATE]: 'import',
};

/** The machines a feature switch keeps back while it is off. */
const SWITCHED: readonly PreparationDeviceType[] = [
  PreparationDeviceType.SANREMO_YOU,
  PreparationDeviceType.MOVE2,
];

/** The machines to choose from, without those behind a switch that is off. */
export function machineChoices(
  features: Readonly<Record<string, boolean>>,
): PreparationDeviceType[] {
  return MACHINES.filter(
    (type) => !SWITCHED.includes(type) || features[type] === true,
  );
}

/** The machine a method of `preparationType` is; undefined for any other method. */
export function machineOfType(
  preparationType: string,
): PreparationDeviceType | undefined {
  return MACHINES.find((type) => (type as string) === preparationType);
}

export type WizardStep = 'choose' | 'connect' | 'done';

/** The steps of the wizard; the choice falls away when the method is the machine. */
export function wizardSteps(
  machine: PreparationDeviceType | undefined,
): WizardStep[] {
  return machine === undefined
    ? ['choose', 'connect', 'done']
    : ['connect', 'done'];
}

export type AddressProblem = 'incomplete';

/**
 * Whether an address cannot be a machine yet: empty, a protocol alone, a
 * name that starts or ends with a dot, or an IP address of fewer than four
 * parts.
 */
export function addressProblem(input: string): AddressProblem | undefined {
  if (input.trim() === '') {
    return 'incomplete';
  }
  const url = normalizeDeviceUrl(input);
  const host = url.replace(/^[a-z]+:\/\//i, '').split(/[/:]/)[0];
  if (
    host === '' ||
    host.startsWith('.') ||
    host.endsWith('.') ||
    (/^[\d.]+$/.test(host) && host.split('.').length !== 4)
  ) {
    return 'incomplete';
  }
  return undefined;
}

function copy<T>(value: T): T {
  return JSON.parse(JSON.stringify(value ?? {})) as T;
}

/**
 * The connection to store when the wizard is done: the machine with its
 * address or Bluetooth device, its own settings completed. The settings of
 * the same machine, also of one that was disconnected or forgotten, stay, so
 * a learned lag is not lost; those of another machine do not carry over.
 */
export function connectionFor(
  previous: Connection,
  type: PreparationDeviceType,
  link: { url?: string; bluetoothId?: string; bluetoothName?: string },
): IConnectedPreparationDevice {
  const { machine, ...kept } = copy(previous.customParams as Params);
  const keep =
    previous.type === type ||
    (previous.type === PreparationDeviceType.NONE &&
      (machine === undefined || machine === type));
  // A machine new to the method starts new brews per bean; one that was
  // connected before keeps what it had, also the start it never stored.
  const fresh = !keep || Object.keys(kept).length === 0;
  return completedConnection({
    type,
    url: link.url ?? '',
    bluetoothId: link.bluetoothId ?? '',
    bluetoothName: link.bluetoothName ?? '',
    customParams: {
      ...deviceParams(type),
      ...(fresh && stopModes(type).length > 0
        ? { [STOP_START_PARAM]: NEW_STOP_START }
        : {}),
      ...(keep ? kept : {}),
    },
  });
}

/**
 * The method no longer uses its machine; address, Bluetooth device and lag
 * stay, marked with the machine they belong to.
 */
export function disconnectedConnection(
  device: Connection,
): IConnectedPreparationDevice {
  const kept = copy(device as IConnectedPreparationDevice);
  return {
    ...kept,
    type: PreparationDeviceType.NONE,
    customParams: { ...(kept.customParams as Params), machine: device.type },
  };
}

/** As disconnecting, and the address and Bluetooth device go too; the lag stays. */
export function forgottenConnection(
  device: Connection,
): IConnectedPreparationDevice {
  return {
    ...disconnectedConnection(device),
    url: '',
    bluetoothId: '',
    bluetoothName: '',
  };
}

export interface MachineSettingsChoice {
  readonly wakeLock: boolean;
  readonly stayConnected: boolean;
  readonly stopOnNoWeightChange: boolean;
}

const MACHINE_SETTINGS = {
  wakeLock: 'wake_lock',
  stayConnected: 'bluetooth_scale_stay_connected',
  stopOnNoWeightChange: 'bluetooth_scale_espresso_stop_on_no_weight_change',
} as const satisfies Record<keyof MachineSettingsChoice, keyof ISettings>;

type MachineSettingKey = (typeof MACHINE_SETTINGS)[keyof MachineSettingsChoice];

/** The wizard's choice as the settings stand now; they apply to all methods. */
export function machineSettingsOf(
  settings: DeepReadonly<ISettings>,
): MachineSettingsChoice {
  return {
    wakeLock: settings.wake_lock,
    stayConnected: settings.bluetooth_scale_stay_connected,
    stopOnNoWeightChange:
      settings.bluetooth_scale_espresso_stop_on_no_weight_change,
  };
}

/** The settings the user switched in the wizard, on or off; the rest stay. */
export function chosenMachineSettings(
  choice: MachineSettingsChoice,
  settings: DeepReadonly<ISettings>,
): Partial<Pick<ISettings, MachineSettingKey>> {
  const patch: Partial<Pick<ISettings, MachineSettingKey>> = {};
  for (const [key, setting] of Object.entries(MACHINE_SETTINGS) as [
    keyof MachineSettingsChoice,
    MachineSettingKey,
  ][]) {
    if (choice[key] !== settings[setting]) {
      patch[setting] = choice[key];
    }
  }
  return patch;
}

export interface MachinePageSections {
  readonly link: MachineLink;
  readonly address: boolean;
  /** Whether the app stops the machine at a weight ("Stop at weight"). */
  readonly stop: boolean;
  /** The sentence under the page: what stays on this device. */
  readonly foot: string;
}

/** What the page of a machine shows besides its connection. */
export function machinePageSections(
  type: PreparationDeviceType,
): MachinePageSections {
  const link = LINKS[type] ?? 'wifi';
  return {
    link,
    address: link !== 'bluetooth',
    stop: stopModes(type).length > 0,
    // The Sanremo YOU keeps temperatures and schedule itself (concept K9 V4).
    foot:
      type === PreparationDeviceType.SANREMO_YOU
        ? 'SANREMO_MACHINE_THIS_DEVICE'
        : 'PREPARATION_MACHINE_THIS_DEVICE',
  };
}

/** One lag of a machine as its page shows it. */
export interface LagEntry {
  readonly key: StopProgram;
  readonly mode: StopMode;
  /** The field of `customParams` that holds it. */
  readonly param: string;
  /** The value the machine uses. */
  readonly seconds: number;
  /** The value "Reset" sets: the one the machine starts with. */
  readonly reset: number;
  /** The smallest value the user can set. */
  readonly min: number;
  /** Learned from the shots (Sanremo programs in the barista mode). */
  readonly learned: boolean;
  /** How far the shots missed their target, oldest first. */
  readonly misses: readonly number[];
  readonly summary: LagSummary;
}

/** The value a Sanremo YOU falls back to, for every program (sanremoYOUDevice.ts). */
const SANREMO_LAG = 0.9;
// What connecting a Move 2 sets and its device falls back to (move2Device.ts).
const MOVE2_LAG = 0.9;
const XENIA_LAG = 1.35;

const PROGRAMS: readonly { key: StopProgram; param: string }[] = [
  { key: 'P1', param: 'residualLagTimeP1' },
  { key: 'P2', param: 'residualLagTimeP2' },
  { key: 'P3', param: 'residualLagTimeP3' },
  { key: 'M', param: 'residualLagTimeM' },
];

function stored(params: Params, param: string): unknown {
  return params[param];
}

/** A value set and not 0, else the fallback, as the machines read it. */
function orFallback(value: unknown, fallback: number): number {
  return typeof value === 'number' && value !== 0 ? value : fallback;
}

function entry(
  key: StopProgram,
  mode: StopMode,
  param: string,
  seconds: number,
  reset: number,
  min: number,
  learned: boolean,
  misses: number[],
): LagEntry {
  return {
    key,
    mode,
    param,
    seconds,
    reset,
    min,
    learned,
    misses,
    summary: lagState(misses, !learned),
  };
}

/** The field of `customParams` with when the user last set lag `param`. */
function setAtParam(param: string): string {
  return `${param}SetAt`;
}

/** The lags a Sanremo YOU learns, one per program, from the shots since each was set. */
function programEntries(
  params: Params,
  baristaShots: readonly unknown[],
  preparationUuid: string,
): LagEntry[] {
  return PROGRAMS.map(({ key, param }) => {
    const value = stored(params, param);
    return entry(
      key,
      'barista',
      param,
      typeof value === 'number' ? value : SANREMO_LAG,
      SANREMO_LAG,
      0,
      true,
      lagShots(
        baristaShots,
        preparationUuid,
        key,
        orFallback(stored(params, setAtParam(param)), 0),
      ),
    );
  });
}

/** The field of `customParams` with the lag of a new brew on a Sanremo program. */
function brewLagParam(program: StopProgram): string {
  return `brewResidualLagTime${program}`;
}

/**
 * The lag a new brew on a Sanremo YOU uses for `program`: its own value once
 * set on the machine page, before that, and for a place, the one value the
 * brew form always had (0 there meaning the fallback, as the machine reads it).
 */
export function sanremoBrewLag(
  params: Params,
  program: StopProgram | undefined,
): number {
  const own = program && stored(params, brewLagParam(program));
  return typeof own === 'number'
    ? own
    : orFallback(stored(params, 'residualLagTime'), SANREMO_LAG);
}

/**
 * The lags of the machine of method `preparationUuid`. A Sanremo YOU learns
 * one per program in the barista mode, with how the shots of `baristaShots`
 * since it was last set hit their target (only those carry program and
 * target), and keeps one per program for new brews, which the user sets; a
 * Move 2 and a Xenia have one for new brews. Each reads as its machine reads it.
 */
export function lagEntries(
  device: Connection,
  baristaShots: readonly unknown[],
  preparationUuid: string,
): LagEntry[] {
  const params = (device.customParams ?? {}) as Params;
  switch (device.type) {
    case PreparationDeviceType.SANREMO_YOU:
      return [
        ...programEntries(params, baristaShots, preparationUuid),
        ...PROGRAMS.map(({ key }) =>
          entry(
            key,
            'brew',
            brewLagParam(key),
            sanremoBrewLag(params, key),
            SANREMO_LAG,
            0,
            false,
            [],
          ),
        ),
      ];
    case PreparationDeviceType.MOVE2:
    case PreparationDeviceType.XENIA: {
      const reset =
        device.type === PreparationDeviceType.MOVE2 ? MOVE2_LAG : XENIA_LAG;
      return [
        entry(
          'single',
          'brew',
          'residualLagTime',
          orFallback(stored(params, 'residualLagTime'), reset),
          reset,
          0.1,
          false,
          [],
        ),
      ];
    }
    default:
      return [];
  }
}

/**
 * The connection with one lag set, to two decimals; a program lag also with
 * when (unix seconds), as its shots before tell nothing about the new value.
 */
export function withLag(
  device: Connection,
  param: string,
  seconds: number,
  setAt: number,
): IConnectedPreparationDevice {
  const changed = copy(device as IConnectedPreparationDevice);
  changed.customParams = {
    ...(changed.customParams as Params),
    [param]: Math.round(seconds * 100) / 100,
    ...(PROGRAMS.some((program) => program.param === param) && {
      [setAtParam(param)]: setAt,
    }),
  };
  return changed;
}

/** One program of a machine in one mode: where it stops, with its lag. */
export interface StopEntry {
  readonly mode: StopMode;
  readonly program: StopProgram;
  /** The field of `customParams` with the weight. */
  readonly weightParam: string;
  /** Grams; 0 when "Stop at weight" is off. */
  readonly weight: number;
  /** Xenia: whether the lag is counted in ("Brew by weight" active). */
  readonly brewByWeight?: boolean;
  readonly lag: LagEntry;
}

/**
 * Every program of the machine of method `preparationUuid` in each mode the
 * app stops it: the barista mode first, then new brews.
 */
export function stopEntries(
  device: Connection,
  baristaShots: readonly unknown[],
  preparationUuid: string,
): StopEntry[] {
  const params = (device.customParams ?? {}) as Params;
  return lagEntries(device, baristaShots, preparationUuid).map((lag) => ({
    mode: lag.mode,
    program: lag.key,
    weightParam: stopWeightParam(lag.mode, lag.key),
    weight: stopWeight(params, lag.mode, lag.key),
    ...(device.type === PreparationDeviceType.XENIA && {
      brewByWeight: params[XENIA_BREW_BY_WEIGHT_PARAM] === true,
    }),
    lag,
  }));
}

/** What the sheet of a program changes. */
export interface StopValues {
  readonly weight: number;
  readonly lag: number;
  readonly brewByWeight?: boolean;
}

/**
 * The connection with what changed in the sheet of `stop`: the weight to one
 * decimal, the lag as `withLag` sets it, a Xenia's "Brew by weight". What did
 * not change is not written, so a value only read never becomes stored.
 * Undefined when nothing changed.
 */
export function withStop(
  device: Connection,
  stop: StopEntry,
  values: StopValues,
  setAt: number,
): IConnectedPreparationDevice | undefined {
  let changed: IConnectedPreparationDevice | undefined;
  const params = () => (changed ?? device).customParams as Params;
  const weight = Math.round(Math.max(0, values.weight) * 10) / 10;
  if (weight !== stop.weight) {
    changed = {
      ...copy(device as IConnectedPreparationDevice),
      customParams: { ...params(), [stop.weightParam]: weight },
    };
  }
  if (
    values.brewByWeight !== undefined &&
    values.brewByWeight !== stop.brewByWeight
  ) {
    changed = {
      ...copy(changed ?? (device as IConnectedPreparationDevice)),
      customParams: {
        ...params(),
        [XENIA_BREW_BY_WEIGHT_PARAM]: values.brewByWeight,
      },
    };
  }
  if (Math.round(values.lag * 100) !== Math.round(stop.lag.seconds * 100)) {
    changed = withLag(changed ?? device, stop.lag.param, values.lag, setAt);
  }
  return changed;
}

/** Seconds as the page shows them: two decimals and the unit, e.g. "0,90 s". */
export function secondsText(seconds: number, language: string): string {
  return `${numberText(seconds, language, { min: 2, max: 2 })}\u00a0s`;
}

/** What the button at the end of the device row does. */
export type DeviceRowAction = 'on' | 'off' | 'retry';

export interface DeviceRowView {
  /** Translation key of the state word. */
  readonly state: string;
  readonly warn: boolean;
  readonly action: DeviceRowAction | undefined;
  /** Translation key of the button, empty without one. */
  readonly actionLabel: string;
}

const ROW_VIEWS: Record<MachinePower, DeviceRowView> = {
  checking: {
    state: 'PREPARATION_MACHINE_STATE_CHECKING',
    warn: false,
    action: undefined,
    actionLabel: '',
  },
  on: {
    state: 'PREPARATION_MACHINE_STATE_ON',
    warn: false,
    action: 'off',
    actionLabel: 'MACHINE_POWER_STANDBY',
  },
  off: {
    state: 'PREPARATION_MACHINE_STATE_STANDBY',
    warn: false,
    action: 'on',
    actionLabel: 'MACHINE_POWER_ON',
  },
  offline: {
    state: 'PREPARATION_MACHINE_STATE_OFFLINE',
    warn: true,
    action: 'retry',
    actionLabel: 'PREPARATION_MACHINE_RECONNECT',
  },
};

/**
 * The device row of a machine: a machine that can be switched shows whether
 * it is on and offers the one switch that changes that ("Turn on" in
 * standby, "Switch to standby" when on), or to ask again when it does not
 * answer. Any other machine is shown as saved, without a button.
 */
export function deviceRowView(
  power: MachinePower,
  switchable: boolean,
): DeviceRowView {
  return switchable
    ? ROW_VIEWS[power]
    : {
        state: 'PREPARATION_MACHINE_STATE_SAVED',
        warn: false,
        action: undefined,
        actionLabel: '',
      };
}

/**
 * The machine page reads the power once; when a part of the page later
 * reaches the machine, or loses it, a state that says otherwise is read again.
 */
export function powerOutdated(power: MachinePower, reached: boolean): boolean {
  return reached ? power === 'offline' : power === 'on' || power === 'off';
}

const MIN_LAG = 0.1;
const MAX_LAG = 2.0;
const LAG_STEP = 0.05;
/** How far one shot moves the lag towards its ideal value. */
const LAG_SMOOTHING = 0.5;
/** Below this flow (g/s) at the stop the miss says nothing about the lag. */
const MIN_LAG_FLOW = 0.1;

/**
 * The lag after a shot the weight stopped: half way to the lag that would
 * have hit the target, between 0.1 and 2 s, in steps of 0.05 s. A shot
 * stopped by hand (no frame that exceeded the weight) or with almost no flow
 * at the stop keeps `currentLag`. `finalWeight` is the cup; by default the
 * last frame, which a machine writes after its stop too.
 */
export function nextResidualLag(
  history: {
    readonly brewbyweight: readonly Pick<
      IBrewByWeight,
      | 'calc_exceeds_weight'
      | 'average_flow_rate'
      | 'target_weight'
      | 'actual_scale_weight'
    >[];
  },
  currentLag: number,
  finalWeight?: number,
): number {
  const frames = history.brewbyweight;
  const trigger = frames.find((frame) => frame.calc_exceeds_weight === true);
  if (!trigger) {
    return currentLag;
  }
  const flow = trigger.average_flow_rate;
  if (!flow || flow < MIN_LAG_FLOW) {
    return currentLag;
  }
  const cup = finalWeight ?? frames[frames.length - 1].actual_scale_weight;
  const idealLag = currentLag + (cup - trigger.target_weight) / flow;
  const smoothed = currentLag * (1 - LAG_SMOOTHING) + idealLag * LAG_SMOOTHING;
  const clamped = Math.min(MAX_LAG, Math.max(MIN_LAG, smoothed));
  return parseFloat((Math.round(clamped / LAG_STEP) * LAG_STEP).toFixed(2));
}
