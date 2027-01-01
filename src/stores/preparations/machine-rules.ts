import type { LagLesson } from '../../brew-session/rules/lag-lesson';
import {
  SANREMO_LAG,
  SANREMO_PROGRAMS,
  sanremoProgramLag,
  sanremoProgramNamed,
} from '../../classes/preparationDevice/sanremo/sanremo-programs';
import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { IConnectedPreparationDevice } from '../../interfaces/preparationDevices/iConnectedPreparationDevice';
import { ISettings } from '../../interfaces/settings/iSettings';
import { numberText } from '../core/number-text';
import { DeepReadonly, jsonCopy } from '../core/read-only';
import {
  readSetups,
  scaleFor,
  scaleValuesPatch,
  setupValues,
} from '../settings/scale-role-rules';
import {
  LagShot,
  lagShotsOf,
  lagState,
  LagSummary,
  missesOf,
} from './lag-rules';
import {
  completedConnection,
  deviceParams,
  MachinePower,
  normalizeDeviceUrl,
  switchesMachinePower,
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

/** The machines in the order the wizard offers them. */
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
  const { machine, ...kept } = jsonCopy(
    (previous.customParams ?? {}) as Params,
  );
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
  return {
    ...withParams(device, { machine: device.type }),
    type: PreparationDeviceType.NONE,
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
  /** Of the scale for espresso; none without a scale. */
  readonly stayConnected?: boolean;
  readonly stopOnNoWeightChange: boolean;
}

/** The scale an espresso machine brews with; '' without one. */
function espressoScale(settings: DeepReadonly<ISettings>): string {
  const setups = readSetups(settings);
  return scaleFor(PREPARATION_STYLE_TYPE.ESPRESSO, setups)?.id ?? '';
}

/** The wizard's choice as the settings stand now; they apply to all methods. */
export function machineSettingsOf(
  settings: DeepReadonly<ISettings>,
): MachineSettingsChoice {
  const scale = espressoScale(settings);
  return {
    wakeLock: settings.wake_lock,
    ...(scale && {
      stayConnected: setupValues(settings, scale).stayConnected,
    }),
    stopOnNoWeightChange:
      settings.bluetooth_scale_espresso_stop_on_no_weight_change,
  };
}

/** The settings the user switched in the wizard, on or off; the rest stay. */
export function chosenMachineSettings(
  choice: MachineSettingsChoice,
  settings: DeepReadonly<ISettings>,
): Partial<ISettings> {
  const now = machineSettingsOf(settings);
  return {
    ...(choice.wakeLock !== now.wakeLock && { wake_lock: choice.wakeLock }),
    ...(choice.stopOnNoWeightChange !== now.stopOnNoWeightChange && {
      bluetooth_scale_espresso_stop_on_no_weight_change:
        choice.stopOnNoWeightChange,
    }),
    ...(choice.stayConnected !== undefined &&
      now.stayConnected !== undefined &&
      choice.stayConnected !== now.stayConnected &&
      scaleValuesPatch(settings, espressoScale(settings), {
        stay_connected: choice.stayConnected,
      })),
  };
}

/**
 * What a machine tells for a check: its values, its profiles or its last shot. One over
 * Bluetooth reports nothing before a shot runs, so it tells by its `link` alone.
 */
export type MachineReport = 'link' | 'values' | 'profiles' | 'shot';

export function machineReport(type: PreparationDeviceType): MachineReport {
  switch (type) {
    case PreparationDeviceType.MOVE2:
      return 'link';
    case PreparationDeviceType.METICULOUS:
      return 'profiles';
    case PreparationDeviceType.GAGGIMATE:
    case PreparationDeviceType.GAGGIUINO:
      return 'shot';
    default:
      return 'values';
  }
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
    // The Sanremo YOU keeps temperatures and schedule itself.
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

// What connecting a Move 2 sets and its device falls back to (move2Device.ts).
const MOVE2_LAG = 0.9;
const XENIA_LAG = 1.35;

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
function programEntries(params: Params, told: readonly LagShot[]): LagEntry[] {
  return SANREMO_PROGRAMS.map(({ program: key, lagParam: param }) => {
    const value = stored(params, param);
    return entry(
      key,
      'barista',
      param,
      typeof value === 'number' ? value : SANREMO_LAG,
      SANREMO_LAG,
      0,
      true,
      missesOf(told, key, orFallback(stored(params, setAtParam(param)), 0)),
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
 * Seconds the coffee of a Sanremo YOU runs on after a stop of this program: as the barista mode
 * has `learned` it, or as it is set for a new brew. What is brewed from a place has no lag of
 * its own to learn.
 */
export function sanremoLag(
  params: Params,
  program: StopProgram,
  learned: boolean,
): number {
  const own = learned ? sanremoProgramNamed(program) : undefined;
  return own
    ? sanremoProgramLag(params, own.number)
    : sanremoBrewLag(params, program);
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
        ...programEntries(params, lagShotsOf(baristaShots, preparationUuid)),
        ...SANREMO_PROGRAMS.map(({ program: key }) =>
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

/** The connection with these settings of the machine; all others stay. */
export function withParams(
  device: Connection,
  settings: Readonly<Params>,
): IConnectedPreparationDevice {
  const changed = jsonCopy(device as IConnectedPreparationDevice);
  changed.customParams = { ...(changed.customParams as Params), ...settings };
  return changed;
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
  return withParams(device, {
    [param]: Math.round(seconds * 100) / 100,
    ...(SANREMO_PROGRAMS.some((program) => program.lagParam === param) && {
      [setAtParam(param)]: setAt,
    }),
  });
}

/**
 * The connection with the lag a shot taught a program, given by the number
 * the machine reports. A lag that is no longer the one the shot ran with, as
 * after "Reset" on the machine page, stays: the shot tells nothing about it.
 * When it was learned is not noted, for the shots before still count.
 */
export function withLearnedLag(
  device: Connection,
  programNumber: number,
  { used, lag }: LagLesson,
): IConnectedPreparationDevice {
  const program = SANREMO_PROGRAMS.find(
    (each) => each.number === programNumber,
  );
  const isUsed = sanremoProgramLag(device.customParams, programNumber) === used;
  return program && isUsed
    ? withParams(device, { [program.lagParam]: lag })
    : jsonCopy(device as IConnectedPreparationDevice);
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

function stopEntry(device: Connection, lag: LagEntry): StopEntry {
  const params = (device.customParams ?? {}) as Params;
  return {
    mode: lag.mode,
    program: lag.key,
    weightParam: stopWeightParam(lag.mode, lag.key),
    weight: stopWeight(params, lag.mode, lag.key),
    ...(device.type === PreparationDeviceType.XENIA && {
      brewByWeight: params[XENIA_BREW_BY_WEIGHT_PARAM] === true,
    }),
    lag,
  };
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
  return lagEntries(device, baristaShots, preparationUuid).map((lag) =>
    stopEntry(device, lag),
  );
}

/**
 * The programs of a Sanremo YOU in the barista mode alone, for who has walked
 * through its shots already: `told` is what these tell about the lags.
 */
export function baristaStops(
  device: Connection,
  told: readonly LagShot[],
): StopEntry[] {
  return programEntries((device.customParams ?? {}) as Params, told).map(
    (lag) => stopEntry(device, lag),
  );
}

/** What the sheet of a program changes. */
export interface StopValues {
  readonly weight: number;
  readonly lag: number;
}

/**
 * The connection with what changed in the sheet of `stop`: the weight to one
 * decimal, the lag as `withLag` sets it. What did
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
  const weight = Math.round(Math.max(0, values.weight) * 10) / 10;
  if (weight !== stop.weight) {
    changed = withParams(device, { [stop.weightParam]: weight });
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

/** What the button in the head of the machine page does. */
export type StandAction = 'on' | 'off' | 'retry';

/** How a machine stands now, as the head of its page says it. All texts are keys. */
export interface MachineStand {
  readonly state: string;
  /** The machine answers, or a brew holds it: a full dot, else a ring. */
  readonly isOn: boolean;
  /** The button; none for a machine the app cannot switch. */
  readonly button?: {
    readonly label: string;
    /** None while the machine is asked. */
    readonly action?: StandAction;
    /** What to do next, in the colour of the app. */
    readonly isMain: boolean;
  };
  /** A sentence in its place. */
  readonly note?: string;
}

const NO_ACCESS = 'MACHINE_STOP.STATE_NO_ACCESS';

const BY_POWER: Record<MachinePower, MachineStand> = {
  checking: {
    state: 'PREPARATION_MACHINE_STATE_CHECKING',
    isOn: false,
    button: { label: 'SANREMO_MACHINE_READING', isMain: false },
  },
  on: {
    state: 'PREPARATION_MACHINE_STATE_ON',
    isOn: true,
    button: { label: 'MACHINE_POWER_STANDBY', action: 'off', isMain: false },
  },
  off: {
    state: 'PREPARATION_MACHINE_STATE_STANDBY',
    isOn: false,
    button: { label: 'MACHINE_POWER_ON', action: 'on', isMain: true },
  },
  offline: {
    state: 'PREPARATION_MACHINE_STATE_OFFLINE',
    isOn: false,
    button: {
      label: 'PREPARATION_MACHINE_RECONNECT',
      action: 'retry',
      isMain: true,
    },
  },
};

/** What the page knows of the machine now. */
export interface KnownOfMachine {
  readonly power: MachinePower;
  /** The phone keeps the app from the Wi-Fi. */
  readonly isBlocked: boolean;
  /** A Meticulous: whether it has answered; undefined while it is asked. */
  readonly answers?: boolean;
  /** A Move 2: an open brew holds the connection. */
  readonly isHeld?: boolean;
}

function unswitchedState(
  type: PreparationDeviceType,
  { answers, isHeld }: KnownOfMachine,
): Pick<MachineStand, 'state' | 'isOn'> {
  if (type === PreparationDeviceType.METICULOUS) {
    return answers === undefined
      ? { state: BY_POWER.checking.state, isOn: false }
      : answers
        ? { state: 'MACHINE_PAGE.REACHABLE', isOn: true }
        : { state: BY_POWER.offline.state, isOn: false };
  }
  return type === PreparationDeviceType.MOVE2 && isHeld
    ? { state: 'MACHINE_PAGE.CONNECTED', isOn: true }
    : { state: 'PREPARATION_MACHINE_STATE_SAVED', isOn: false };
}

const NOTES: Partial<Record<PreparationDeviceType, string>> = {
  [PreparationDeviceType.GAGGIMATE]: 'MACHINE_PAGE.IMPORTS_IN_BREW',
  [PreparationDeviceType.GAGGIUINO]: 'MACHINE_PAGE.IMPORTS_IN_BREW',
  [PreparationDeviceType.XENIA]: 'MACHINE_PAGE.NEEDS_V2',
};

/**
 * How the machine of `device` stands. One that the app can switch says whether it is on and
 * has the one button that changes that, or that asks again. Of the others the page asks only
 * a Meticulous; they have a sentence on when the app talks to them. Nothing of it is a fault,
 * so nothing warns.
 */
export function machineStand(
  device: Connection,
  known: KnownOfMachine,
): MachineStand {
  if (switchesMachinePower(device)) {
    return known.isBlocked
      ? {
          state: NO_ACCESS,
          isOn: false,
          button: { ...BY_POWER.offline.button, isMain: false },
        }
      : BY_POWER[known.power];
  }
  const { state, isOn } = unswitchedState(device.type, known);
  return {
    state: known.isBlocked ? NO_ACCESS : state,
    isOn: isOn && !known.isBlocked,
    note:
      known.isHeld && isOn
        ? 'MACHINE_PAGE.HELD_BY_BREW'
        : (NOTES[device.type] ?? 'MACHINE_PAGE.CONNECTS_ITSELF'),
  };
}

/**
 * The machine page reads the power once; when a part of the page later
 * reaches the machine, or loses it, a state that says otherwise is read again.
 */
export function powerOutdated(power: MachinePower, reached: boolean): boolean {
  return reached ? power === 'offline' : power === 'on' || power === 'off';
}
