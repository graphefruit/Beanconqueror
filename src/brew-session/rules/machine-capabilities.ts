import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import type { IXeniaParams } from '../../interfaces/preparationDevices/iXeniaParams';
import type { IMeticulousParams } from '../../interfaces/preparationDevices/meticulous/iMeticulousParams';
import type { ISanremoYOUParams } from '../../interfaces/preparationDevices/sanremoYOU/iSanremoYOUParams';
import { sanremoControls } from '../../stores/brews/sanremo-brew-rules';
import { positiveDecimal } from '../../stores/core/number-text';
import type { ChosenAtMachine, MachineConnection } from '../brew-session';

/** A value a machine sends while its shot runs. */
export type MachineReading =
  'weight' | 'flow' | 'pressure' | 'temperature' | 'water';

/**
 * What a brew chose at its machine, as far as its start and its end at a weight depend
 * on it. Sanremo YOU and Move 2 name that weight alike.
 */
export type MachineChoice = Partial<
  Pick<ISanremoYOUParams, 'selectedMode' | 'stopAtWeight'> &
    Pick<IMeticulousParams, 'chosenProfileId'> &
    Pick<
      IXeniaParams,
      | 'scriptStartId'
      | 'scriptAtWeightReachedId'
      | 'scriptAtWeightReachedNumber'
    >
>;

/** The machine of a brew with what the brew chose at it. */
export interface ChosenMachine {
  readonly type: PreparationDeviceType;
  readonly choice: MachineChoice;
}

/**
 * The machine of a brew as the rules ask for it, also while it is out of reach. Undefined
 * until it has answered, and for a brew that has nothing of a machine, as a stored one
 * that was made without it.
 */
export function chosenMachine(
  connection: MachineConnection | undefined,
  chosen: ChosenAtMachine | undefined,
): ChosenMachine | undefined {
  if (!connection?.driver || !chosen) {
    return undefined;
  }
  const { type } = connection;
  const params = chosen.type === type ? chosen.params : undefined;
  return { type, choice: params ?? {} };
}

/** What the app can do with a machine, as far as its driver goes. */
export interface MachineCapabilities {
  readonly live: readonly MachineReading[];
  /** What it tells only as its shot begins: no value of the shot itself. */
  readonly atStart: readonly MachineReading[];
  /** No thermometer measures beside it, though it sends no temperature itself. */
  readonly withoutThermometer: boolean;
  /** It tells that its shot began, also one that was started at the machine. */
  readonly reportsShot: boolean;
  /** Whether "Start" in the app starts its shot. */
  readonly startedByApp: (choice: MachineChoice) => boolean;
  readonly stoppedByApp: boolean;
  /**
   * Whether the app stops its shot at a weight. A script of its own that it runs there
   * instead need not stop it. As long as the field has the focus, the weight is still text.
   */
  readonly stoppedAtWeight: (choice: MachineChoice) => boolean;
  /**
   * When the app stops a shot that it controls because the coffee has stopped
   * flowing: only before a weight that is set for it, as it runs to its own end
   * without one, or in any case.
   */
  readonly stoppedWhenDry: 'beforeWeight' | 'always' | 'never';
  /**
   * The app stops a shot that it controls once the pressure has fallen to the threshold
   * of the settings, as the machine presses on after that into a cup that nothing weighs.
   */
  readonly stoppedWhenPressureFalls: boolean;
  /**
   * A brew that runs already stops when the app finds it: its scripts belong to its own
   * start and would run in the middle of that shot.
   */
  readonly endsRunningBrew: boolean;
  /** The app follows none of its shots and takes them over afterwards. */
  readonly importOnly: boolean;
}

const IMPORT_ONLY: MachineCapabilities = {
  live: [],
  atStart: [],
  withoutThermometer: false,
  reportsShot: false,
  startedByApp: () => false,
  stoppedByApp: false,
  stoppedAtWeight: () => false,
  stoppedWhenDry: 'never',
  stoppedWhenPressureFalls: false,
  endsRunningBrew: false,
  importOnly: true,
};

export const MACHINE_CAPABILITIES: Readonly<
  Record<PreparationDeviceType, MachineCapabilities | null>
> = {
  [PreparationDeviceType.NONE]: null,
  [PreparationDeviceType.SANREMO_YOU]: {
    live: ['pressure', 'temperature', 'water'],
    atStart: [],
    withoutThermometer: false,
    reportsShot: true,
    startedByApp: ({ selectedMode }) => sanremoControls(selectedMode),
    stoppedByApp: true,
    stoppedAtWeight: ({ selectedMode, stopAtWeight }) =>
      selectedMode !== SanremoYOUMode.LISTENING &&
      positiveDecimal(stopAtWeight) > 0,
    stoppedWhenDry: 'beforeWeight',
    stoppedWhenPressureFalls: false,
    endsRunningBrew: false,
    importOnly: false,
  },
  // Ends each shot itself, by its profile.
  [PreparationDeviceType.METICULOUS]: {
    live: ['weight', 'flow', 'pressure'],
    atStart: [],
    withoutThermometer: true,
    reportsShot: true,
    startedByApp: ({ chosenProfileId }) => !!chosenProfileId,
    stoppedByApp: false,
    stoppedAtWeight: () => false,
    stoppedWhenDry: 'never',
    stoppedWhenPressureFalls: false,
    endsRunningBrew: false,
    importOnly: false,
  },
  [PreparationDeviceType.XENIA]: {
    live: ['pressure', 'temperature'],
    atStart: [],
    withoutThermometer: false,
    reportsShot: false,
    startedByApp: ({ scriptStartId }) => scriptStartId > 0,
    stoppedByApp: true,
    stoppedAtWeight: ({
      scriptStartId,
      scriptAtWeightReachedId,
      scriptAtWeightReachedNumber,
    }) =>
      scriptStartId > 0 &&
      !(scriptAtWeightReachedId > 0) &&
      positiveDecimal(scriptAtWeightReachedNumber) > 0,
    stoppedWhenDry: 'always',
    stoppedWhenPressureFalls: true,
    endsRunningBrew: true,
    importOnly: false,
  },
  [PreparationDeviceType.MOVE2]: {
    live: ['pressure'],
    // It drops while water leaves the boiler.
    atStart: ['temperature'],
    withoutThermometer: false,
    reportsShot: false,
    startedByApp: () => true,
    stoppedByApp: true,
    stoppedAtWeight: ({ stopAtWeight }) => positiveDecimal(stopAtWeight) > 0,
    stoppedWhenDry: 'beforeWeight',
    stoppedWhenPressureFalls: false,
    endsRunningBrew: false,
    importOnly: false,
  },
  [PreparationDeviceType.GAGGIUINO]: IMPORT_ONLY,
  [PreparationDeviceType.GAGGIMATE]: IMPORT_ONLY,
};

/** The first search for the machine of a method is not over, so nobody knows what it measures. */
export function isLookedFor(
  connection: MachineConnection | undefined,
): boolean {
  return !!connection && connection.connected === undefined;
}

/**
 * No brew begins by a tap or a sensor until it is found: nobody knows yet what that would start. One
 * whose shots are only imported has no part in a brew.
 */
export function holdsUpStart(
  connection: MachineConnection | undefined,
): boolean {
  return (
    isLookedFor(connection) &&
    MACHINE_CAPABILITIES[connection.type]?.importOnly !== true
  );
}

/** What a machine sends while its shot runs: nothing where its shots are imported. */
export function readingsOf(
  type: PreparationDeviceType | null | undefined,
): readonly MachineReading[] {
  return (type && MACHINE_CAPABILITIES[type]?.live) ?? [];
}

/**
 * Whether a machine ends its shots itself, as by their profile: the app follows them,
 * but cannot stop it.
 */
export function endsItself(machine: ChosenMachine | undefined): boolean {
  const capabilities = machine && MACHINE_CAPABILITIES[machine.type];
  return capabilities?.reportsShot === true && !capabilities.stoppedByApp;
}

/**
 * Whether the shot of a brew ends at its weight with what is chosen: the app stops the
 * machine there, or that ends it itself. A webhook has nothing to stop then.
 */
export function endsAtWeight(machine: ChosenMachine | undefined): boolean {
  const capabilities = machine && MACHINE_CAPABILITIES[machine.type];
  return (
    endsItself(machine) ||
    capabilities?.stoppedAtWeight(machine.choice) === true
  );
}

/**
 * A machine whose shot the app controls with what is chosen, also when somebody has
 * started it there. One that the app only records is left to the user.
 */
function controlled(
  machine: ChosenMachine | undefined,
): MachineCapabilities | undefined {
  const capabilities = machine && MACHINE_CAPABILITIES[machine.type];
  return capabilities?.startedByApp(machine.choice) ? capabilities : undefined;
}

/** Whether the app stops the shot of a brew whose coffee has stopped flowing. */
export function isStoppedWhenDry(
  machine: ChosenMachine | undefined,
  hasWeight: boolean,
): boolean {
  const when = controlled(machine)?.stoppedWhenDry;
  return when === 'always' || (when === 'beforeWeight' && hasWeight);
}

/** Whether it stops the shot of a brew that the fall of the pressure has ended. */
export function isStoppedWhenPressureFalls(
  machine: ChosenMachine | undefined,
): boolean {
  return controlled(machine)?.stoppedWhenPressureFalls === true;
}
