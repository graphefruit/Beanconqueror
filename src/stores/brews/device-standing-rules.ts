import type {
  BrewAction,
  BrewState,
  WeightStop,
} from '../../brew-session/brew-session';
import type { SilentDevice } from '../../brew-session/rules/deviceSilenceHint';
import { readingsOf } from '../../brew-session/rules/machine-capabilities';
import {
  suppliersInReach,
  type MeasureSources,
  type SourceDevice,
  type Suppliers,
  type UnusedReason,
} from '../../brew-session/rules/measure-sources';
import type { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import type { ScaleSearchState } from '../devices/device-state';

/**
 * How the devices of a brew stand, as pure functions of what the brew session tells and
 * of what is set up: which values have a place, who is missed, and why one does not
 * count. `device-line-rules.ts` and `device-warning-rules.ts` say it in words.
 */

/** A device beside the machine that the user has set up. */
export interface KnownDevice {
  readonly name: string;
  readonly connected: boolean;
  /** Percent, where it tells that. */
  readonly battery?: number;
}

/** The machine of the method. */
export interface KnownMachine {
  readonly type: PreparationDeviceType;
  readonly name: string;
  /** Undefined while it is looked for, as in MachineConnection. */
  readonly connected: boolean | undefined;
  /** Whether it is switched off, where it tells that. */
  readonly isOff?: boolean;
}

export type BesideDevice = Exclude<SourceDevice, 'machine'>;
export type BrewDevice = SourceDevice | 'refractometer';

export interface DeviceFacts {
  /** These five as the brew session tells them. */
  readonly state: BrewState;
  readonly offers: ReadonlySet<BrewAction>;
  readonly sources: MeasureSources;
  readonly silent: Readonly<Partial<Record<SilentDevice, string>>>;
  readonly stopsAt: WeightStop | null;
  readonly machine?: KnownMachine;
  /** By the role in the brew; one that is missing here was never set up. */
  readonly devices: Readonly<
    Partial<Record<Exclude<BrewDevice, 'machine'>, KnownDevice>>
  >;
  /**
   * With two scales set up `devices` has the one of this brew. This is how the search
   * for it stands, and the name of the other.
   */
  readonly scaleSearch?: ScaleSearchState;
  readonly otherScale?: string;
  /** The brew has a field for what a refractometer reads. */
  readonly readsTds: boolean;
}

/** What a device beside the machine measures first of all. */
export const VALUE_OF = {
  scale: 'weight',
  pressureSensor: 'pressure',
  thermometer: 'temperature',
} as const satisfies Record<BesideDevice, string>;
export type FirstValue = (typeof VALUE_OF)[BesideDevice];

/** A value with a place of its own, by its name in a BrewReading. */
export type CellValue = FirstValue | 'secondWeight';

const BESIDE: Readonly<Record<CellValue, BesideDevice>> = {
  weight: 'scale',
  secondWeight: 'scale',
  pressure: 'pressureSensor',
  temperature: 'thermometer',
};
const CELL_VALUES = Object.keys(BESIDE) as readonly CellValue[];

export function isBrewing({ state }: DeviceFacts): boolean {
  return state.phase === 'waiting' || state.phase === 'running';
}

/** From the tap on "Start" to the end nothing is connected or changed. */
export function isLocked(facts: DeviceFacts): boolean {
  return facts.state.phase === 'starting' || isBrewing(facts);
}

/** The first weight on the scale is to begin the brew; until then its clock stands. */
export function waitsForScale({ state }: DeviceFacts): boolean {
  return state.phase === 'waiting' && state.for === 'scale';
}

/** Whether the brew begins or ends by a weight. */
export function needsWeight(facts: DeviceFacts): boolean {
  const { state, sources, stopsAt } = facts;
  // The programs of the barista mode stop at one, whichever comes next.
  const isStoppedAtOne = stopsAt !== null || sources.kind.barista;
  return waitsForScale(facts) || (state.phase !== 'done' && isStoppedAtOne);
}

/**
 * Who delivers as a brew shows it: in the shot also one that is away, as its values go
 * on once it is back, else only those in reach. What a machine tells only as its shot
 * begins is no value of it.
 */
function suppliersNow(facts: DeviceFacts): Suppliers {
  const { sources } = facts;
  const now = isBrewing(facts) ? sources : suppliersInReach(sources);
  return now.temperature === 'machine' &&
    !readingsOf(sources.machine).includes('temperature')
    ? { ...now, temperature: null }
    : now;
}

/** Whether a machine would send the value that is still looked for. */
function isAwaited(value: FirstValue, { machine }: DeviceFacts): boolean {
  return (
    machine !== undefined &&
    machine.connected === undefined &&
    readingsOf(machine.type).includes(value)
  );
}

/** Whether a device that is set up is not connected, or silent since it came back. */
function sendsNothing(
  role: BesideDevice,
  { devices, sources }: DeviceFacts,
): boolean {
  const device = devices[role];
  return (
    device !== undefined && (!device.connected || sources.away.includes(role))
  );
}

/**
 * Whether a value waits for a device that sends nothing. A brew that runs waits for none
 * but a scale that it needs, and that is missed also where none was ever set up.
 */
function isMissed(value: CellValue, facts: DeviceFacts): boolean {
  if (value === 'secondWeight') {
    // Known only of a scale that has been connected.
    return facts.sources.secondWeight !== null && isMissed('weight', facts);
  }
  if (isAwaited(value, facts)) {
    return false;
  }
  const isAway = sendsNothing(BESIDE[value], facts);
  if (value === 'weight' && needsWeight(facts)) {
    return isAway || !facts.devices.scale;
  }
  const counts = value !== 'pressure' || facts.sources.kind.espresso;
  return !isBrewing(facts) && counts && isAway;
}

/** A value of the brew and who sends it, or would. */
export interface Place {
  readonly value: CellValue;
  readonly device: SourceDevice;
}

export function placesOf(facts: DeviceFacts): Place[] {
  const suppliers = suppliersNow(facts);
  return CELL_VALUES.flatMap((value) => {
    const device =
      suppliers[value] ?? (isMissed(value, facts) ? BESIDE[value] : null);
    return device ? [{ value, device }] : [];
  });
}

/** Whether the brew gets a value from a device, or would if it were connected. */
export function hasPlace(device: SourceDevice, facts: DeviceFacts): boolean {
  return placesOf(facts).some((place) => place.device === device);
}

/** How a device stands. */
export type Standing =
  | 'connected'
  /** Connected, and it tells whether it is switched on. */
  | 'on'
  | 'standby'
  /** Connected, but its weight does not count, as the user has said. */
  | 'ignored'
  | 'notConnected'
  /** Of the machine. */
  | 'unreachable'
  /** Nobody has set one up. */
  | 'none'
  | Exclude<ScaleSearchState, 'connected'>;

const IN_REACH: ReadonlySet<Standing> = new Set<Standing>([
  'connected',
  'on',
  'standby',
  'ignored',
]);

export function isInReach(standing: Standing): boolean {
  return IN_REACH.has(standing);
}

function machineStanding(machine: KnownMachine | undefined): Standing {
  if (!machine?.connected) {
    return machine && machine.connected === undefined
      ? 'searching'
      : 'unreachable';
  }
  if (machine.isOff === undefined) {
    return 'connected';
  }
  return machine.isOff ? 'standby' : 'on';
}

function scaleStanding(facts: DeviceFacts): Standing {
  const { devices, scaleSearch, state } = facts;
  if (!devices.scale) {
    return 'none';
  }
  if (devices.scale.connected) {
    const isIgnored = state.phase === 'running' && state.weightIgnored;
    return isIgnored && facts.sources.weight === 'scale'
      ? 'ignored'
      : 'connected';
  }
  return scaleSearch === undefined || scaleSearch === 'connected'
    ? 'notConnected'
    : scaleSearch;
}

export function standingOf(device: BrewDevice, facts: DeviceFacts): Standing {
  switch (device) {
    case 'machine':
      return machineStanding(facts.machine);
    case 'scale':
      return scaleStanding(facts);
    default:
      return facts.devices[device]?.connected ? 'connected' : 'notConnected';
  }
}

/** The key of what to say of a device that is connected, but sends nothing. */
export function silenceOf(
  device: BrewDevice,
  { silent }: DeviceFacts,
): string | undefined {
  if (device === 'scale') {
    return silent.scale;
  }
  return device === 'pressureSensor' ? silent.pressure : undefined;
}

/** Why the brew takes nothing from a device, or would not if it were connected. */
export function unusedReason(
  device: SourceDevice,
  facts: DeviceFacts,
): UnusedReason | undefined {
  const { sources } = facts;
  const unused = sources.unused.find((one) => one.device === device);
  if (unused || device === 'machine' || facts.devices[device]?.connected) {
    return unused?.why;
  }
  if (suppliersNow(facts)[VALUE_OF[device]] === 'machine') {
    return 'machineMeasures';
  }
  return device === 'pressureSensor' && !sources.kind.espresso
    ? 'espressoOnly'
    : undefined;
}
