import {
  SANREMO_PROGRAMS,
  sanremoProgramOfMode,
} from '../../classes/preparationDevice/sanremo/sanremo-programs';
import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import { field, isStoredObject } from '../core/stored-entry-fields';
import { brewSeconds } from '../mills/last-grind';

/**
 * "Stop at weight" of a machine the app stops itself (Sanremo YOU, Move 2,
 * Xenia), as pure functions: the barista mode and the brew form each keep
 * their own weight per program, and a new brew starts from a fixed value,
 * from the last brew with the bean, or from the last brew.
 */

/** Where a value applies: the barista mode, or a new brew in the form. */
export type StopMode = 'barista' | 'brew';

/** A program of the Sanremo YOU, or the one of a machine without programs. */
export type StopProgram = 'P1' | 'P2' | 'P3' | 'M' | 'single';

/** What a new brew starts from. */
export type StopStart =
  | 'fixed'
  | 'bean'
  /** As 'last', but somebody has chosen it. */
  | 'general'
  /** Nobody has chosen anything. */
  | 'last';

/** Those that can be chosen. */
export const STOP_STARTS: readonly StopStart[] = ['fixed', 'bean', 'last'];

/** The field of `customParams` with what a new brew starts from. */
export const STOP_START_PARAM = 'stopWeightStart';

/** What a machine connected from now on starts from; stored ones keep theirs. */
export const NEW_STOP_START: StopStart = 'bean';

/** Where the weight begins as "Stop at weight" is switched on: a double espresso. */
export const SWITCHED_ON_GRAMS = 36;

/** The machines whose shots the app stops at a weight, and their modes. */
const MODES: Partial<Record<PreparationDeviceType, readonly StopMode[]>> = {
  [PreparationDeviceType.SANREMO_YOU]: ['barista', 'brew'],
  [PreparationDeviceType.MOVE2]: ['brew'],
  [PreparationDeviceType.XENIA]: ['brew'],
};

/** The modes in which the app stops a machine at a weight; none for others. */
export function stopModes(type: PreparationDeviceType): readonly StopMode[] {
  return MODES[type] ?? [];
}

/** The programs of a machine with a weight each. */
export function stopPrograms(
  type: PreparationDeviceType,
): readonly StopProgram[] {
  return type === PreparationDeviceType.SANREMO_YOU
    ? SANREMO_PROGRAMS.map((entry) => entry.program)
    : ['single'];
}

/**
 * The field of `customParams` with the weight of `program` in `mode`. The
 * barista mode keeps the fields it always had.
 */
export function stopWeightParam(mode: StopMode, program: StopProgram): string {
  if (program === 'single') {
    return 'brewStopAtWeight';
  }
  return mode === 'barista'
    ? `stopAtWeight${program}`
    : `brewStopAtWeight${program}`;
}

/** A weight as stored: a number of grams, 0 (off) for anything else. */
export function storedWeight(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : 0;
}

/** The weight a program stops at; 0 when "Stop at weight" is off. */
export function stopWeight(
  params: Readonly<Record<string, unknown>>,
  mode: StopMode,
  program: StopProgram,
): number {
  return storedWeight(params[stopWeightParam(mode, program)]);
}

/**
 * What a new brew starts from. A connection that never stored it takes the
 * last brew, as the app did before; the wizard stores it for a new machine.
 */
export function stopStart(
  params: Readonly<Record<string, unknown>>,
): StopStart {
  const stored = params[STOP_START_PARAM];
  return stored === 'general' || STOP_STARTS.includes(stored as StopStart)
    ? (stored as StopStart)
    : 'last';
}

/**
 * The program of the machine settings of a brew whose weight the app stops:
 * a Sanremo YOU by its mode, Move 2 and Xenia have one. Undefined when the
 * app does not stop it: only listening, a place with its own profile, or
 * another machine.
 */
export function brewStopProgram(
  type: unknown,
  mode: unknown,
): StopProgram | undefined {
  switch (type) {
    case PreparationDeviceType.SANREMO_YOU:
      return sanremoProgramOfMode(mode)?.program;
    case PreparationDeviceType.MOVE2:
    case PreparationDeviceType.XENIA:
      return 'single';
    default:
      return undefined;
  }
}

/** What the machine settings of a brew chose to stop at. */
export interface ChosenStop {
  /** Grams; 0 when the brew did not stop at a weight. */
  readonly weight: number;
  /** Xenia: whether the lag was counted in ("Brew by weight" active). */
  readonly brewByWeight?: boolean;
}

interface DeviceBrew {
  readonly type?: unknown;
  readonly params?: Readonly<Record<string, unknown>> | null;
}

/**
 * The stop a stored brew chose, never what it weighed: Xenia keeps it as the
 * weight of its script.
 */
export function chosenStop(deviceBrew: DeviceBrew): ChosenStop {
  const params = deviceBrew.params ?? {};
  return deviceBrew.type === PreparationDeviceType.XENIA
    ? {
        weight: storedWeight(params.scriptAtWeightReachedNumber),
        brewByWeight: params.brew_by_weight_active === true,
      }
    : { weight: storedWeight(params.stopAtWeight) };
}

/** The field of `customParams` with whether a Xenia counts its lag in. */
export const XENIA_BREW_BY_WEIGHT_PARAM = 'brewByWeightActive';

/** The fixed value of a program for new brews, as set on the machine page. */
export function fixedStop(
  params: Readonly<Record<string, unknown>>,
  type: PreparationDeviceType,
  program: StopProgram,
): ChosenStop {
  const weight = stopWeight(params, 'brew', program);
  return type === PreparationDeviceType.XENIA
    ? { weight, brewByWeight: params[XENIA_BREW_BY_WEIGHT_PARAM] === true }
    : { weight };
}

export interface StartChoice {
  readonly start: StopStart;
  /** Uuid of the bean of the new brew; '' without one. */
  readonly bean: string;
  readonly preparation: string;
  readonly type: PreparationDeviceType;
  readonly program: StopProgram;
}

/** What a new brew starts with, and from where. */
export interface StartStop extends ChosenStop {
  readonly from: 'fixed' | 'bean' | 'last';
  /** Uuid of the brew it comes from; '' for the fixed value. */
  readonly brew: string;
}

function deviceBrewOf(brew: Record<string, unknown>): DeviceBrew {
  const device = field(brew, 'preparationDeviceBrew', null);
  return isStoredObject(device) ? device : {};
}

/** Whether a stored brew can be what a new brew of `choice` starts from. */
function startsFrom(
  brew: unknown,
  choice: StartChoice,
): brew is Record<string, unknown> {
  if (
    !isStoredObject(brew) ||
    field(brew, 'method_of_preparation', '') !== choice.preparation ||
    (choice.start === 'bean' && field(brew, 'bean', '') !== choice.bean)
  ) {
    return false;
  }
  const device = deviceBrewOf(brew);
  return (
    device.type === choice.type &&
    brewStopProgram(device.type, device.params?.selectedMode) === choice.program
  );
}

/**
 * The stop a new brew starts with: the fixed value of the program; with
 * "Per bean" the stop chosen in the newest brew of the bean on this method,
 * machine and program; with "Like last time" the newest on them with any
 * bean. Without such a brew, or without a bean, the fixed value. `brews` are
 * the stored brews of the method (an index), so this reads only those.
 */
export function startStop(
  brews: readonly unknown[],
  choice: StartChoice,
  fixed: ChosenStop,
): StartStop {
  const fallback: StartStop = { ...fixed, from: 'fixed', brew: '' };
  if (choice.start === 'fixed' || (choice.start === 'bean' && !choice.bean)) {
    return fallback;
  }
  let newest: Record<string, unknown> | undefined;
  let newestAt = 0;
  for (const brew of brews) {
    if (!startsFrom(brew, choice)) {
      continue;
    }
    // Of brews made at the same time, the one stored first stays.
    const at = brewSeconds(brew);
    if (!newest || at > newestAt) {
      newest = brew;
      newestAt = at;
    }
  }
  if (!newest) {
    return fallback;
  }
  const config = field(newest, 'config', null) as { uuid?: unknown } | null;
  return {
    ...chosenStop(deviceBrewOf(newest)),
    from: choice.start === 'bean' ? 'bean' : 'last',
    brew: typeof config?.uuid === 'string' ? config.uuid : '',
  };
}

const VOLUME_KEYS: Partial<Record<StopProgram, string>> = {
  P1: 'key1',
  P2: 'key2',
  P3: 'key3',
};

/**
 * The volume a Sanremo YOU program is set to at the machine, in ml, from
 * what `/api/doses` answers; undefined for manual, which has none, and for
 * an answer without it.
 */
export function programVolume(
  doses: unknown,
  program: StopProgram,
): number | undefined {
  const key = VOLUME_KEYS[program];
  const value =
    key && doses !== null && typeof doses === 'object'
      ? (doses as Record<string, unknown>)[key]
      : undefined;
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : undefined;
}

/**
 * Whether a program ends by its volume before its weight is reached: a ml of
 * espresso weighs about a gram, so a volume not above the weight stops first.
 */
export function volumeTooSmall(
  volume: number | undefined,
  weight: number,
): boolean {
  return volume !== undefined && weight > 0 && volume <= weight;
}

/**
 * Whether a new brew without a brew to start from keeps the stop the form
 * took from the last brew with the machine, as the app did before: "Like
 * last time" while no fixed value was set on the machine page. Once one is
 * set, also 0 = off, it applies.
 */
export function keepsFormStop(
  params: Readonly<Record<string, unknown>>,
  program: StopProgram,
): boolean {
  return (
    stopStart(params) === 'last' &&
    params[stopWeightParam('brew', program)] === undefined
  );
}

/** A new brew at its machine, as the form has it so far. */
export interface BrewAtMachine {
  /** Uuid of its bean; '' without one. */
  readonly bean: string;
  readonly preparation: string;
  /** Its machine settings, which the form took from the last brew. */
  readonly machine: DeviceBrew | undefined;
  /** `customParams` of the machine page. */
  readonly customParams: Readonly<Record<string, unknown>>;
}

/**
 * The stop a new brew gets from the machine page: `startStop` for its program,
 * or 'form' when it keeps the one the form took. Undefined when the app does
 * not stop this machine in this mode. `brewsOf` gives the stored brews of a
 * preparation.
 */
export function newBrewStop(
  { bean, preparation, machine, customParams }: BrewAtMachine,
  brewsOf: (preparation: string) => readonly unknown[],
): StartStop | 'form' | undefined {
  const program = brewStopProgram(machine?.type, machine?.params?.selectedMode);
  if (!program || !machine.params || !preparation) {
    return undefined;
  }
  const type = machine.type as PreparationDeviceType;
  const start = startStop(
    brewsOf(preparation),
    { start: stopStart(customParams), bean, preparation, type, program },
    fixedStop(customParams, type, program),
  );
  return start.from === 'fixed' && keepsFormStop(customParams, program)
    ? 'form'
    : start;
}

/** What a shot does without "Stop at weight" (V5 T7 point 12). */
export type StopOff = 'hand' | 'program' | 'volume' | 'script';

/**
 * What a shot does when its program does not stop at a weight: a Sanremo
 * program runs to its end (up to its volume, when known), a Xenia runs its
 * script; the manual program and a Move 2 are stopped by hand.
 */
export function stopOffKind(
  type: PreparationDeviceType | undefined,
  program: StopProgram,
  volume: number | undefined,
): StopOff {
  if (type === PreparationDeviceType.XENIA) {
    return 'script';
  }
  if (program === 'M' || program === 'single') {
    return 'hand';
  }
  return volume ? 'volume' : 'program';
}
