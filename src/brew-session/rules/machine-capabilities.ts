import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import type { IXeniaParams } from '../../interfaces/preparationDevices/iXeniaParams';
import type { IMeticulousParams } from '../../interfaces/preparationDevices/meticulous/iMeticulousParams';
import type { ISanremoYOUParams } from '../../interfaces/preparationDevices/sanremoYOU/iSanremoYOUParams';
import { sanremoControls } from '../../stores/brews/sanremo-brew-rules';

/** A value a machine sends while its shot runs. */
export type MachineReading =
  'weight' | 'flow' | 'pressure' | 'temperature' | 'water';

/** What a brew chose at its machine, as far as the start depends on it. */
export type MachineChoice = Partial<
  Pick<ISanremoYOUParams, 'selectedMode'> &
    Pick<IMeticulousParams, 'chosenProfileId'> &
    Pick<IXeniaParams, 'scriptStartId'>
>;

/** The machine of a brew with what the brew chose at it. */
export interface ChosenMachine {
  readonly type: PreparationDeviceType;
  readonly choice: MachineChoice;
}

/** What the app can do with a machine, as far as its driver goes. */
export interface MachineCapabilities {
  readonly live: readonly MachineReading[];
  /** What it tells only as its shot begins: no value of the shot itself. */
  readonly atStart: readonly MachineReading[];
  /** It tells that its shot began, also one that was started at the machine. */
  readonly reportsShot: boolean;
  /** Whether "Start" in the app starts its shot. */
  readonly startedByApp: (choice: MachineChoice) => boolean;
  readonly stoppedByApp: boolean;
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
   * Its driver goes on trying after a first connection in vain, also in the
   * middle of a shot: out of reach it is still the machine of the brew.
   */
  readonly reconnects: boolean;
  /** The app follows none of its shots and takes them over afterwards. */
  readonly importOnly: boolean;
}

const IMPORT_ONLY: MachineCapabilities = {
  live: [],
  atStart: [],
  reportsShot: false,
  startedByApp: () => false,
  stoppedByApp: false,
  stoppedWhenDry: 'never',
  stoppedWhenPressureFalls: false,
  reconnects: false,
  importOnly: true,
};

export const MACHINE_CAPABILITIES: Readonly<
  Record<PreparationDeviceType, MachineCapabilities | null>
> = {
  [PreparationDeviceType.NONE]: null,
  [PreparationDeviceType.SANREMO_YOU]: {
    live: ['pressure', 'temperature', 'water'],
    atStart: [],
    reportsShot: true,
    startedByApp: ({ selectedMode }) => sanremoControls(selectedMode),
    stoppedByApp: true,
    stoppedWhenDry: 'beforeWeight',
    stoppedWhenPressureFalls: false,
    reconnects: false,
    importOnly: false,
  },
  // Ends each shot itself, by its profile.
  [PreparationDeviceType.METICULOUS]: {
    live: ['weight', 'flow', 'pressure'],
    atStart: [],
    reportsShot: true,
    startedByApp: ({ chosenProfileId }) => !!chosenProfileId,
    stoppedByApp: false,
    stoppedWhenDry: 'never',
    stoppedWhenPressureFalls: false,
    reconnects: false,
    importOnly: false,
  },
  [PreparationDeviceType.XENIA]: {
    live: ['pressure', 'temperature'],
    atStart: [],
    reportsShot: false,
    startedByApp: ({ scriptStartId }) => scriptStartId > 0,
    stoppedByApp: true,
    stoppedWhenDry: 'always',
    stoppedWhenPressureFalls: true,
    reconnects: false,
    importOnly: false,
  },
  [PreparationDeviceType.MOVE2]: {
    live: ['pressure'],
    // It drops while water leaves the boiler.
    atStart: ['temperature'],
    reportsShot: false,
    startedByApp: () => true,
    stoppedByApp: true,
    stoppedWhenDry: 'beforeWeight',
    stoppedWhenPressureFalls: false,
    reconnects: true,
    importOnly: false,
  },
  [PreparationDeviceType.GAGGIUINO]: IMPORT_ONLY,
  [PreparationDeviceType.GAGGIMATE]: IMPORT_ONLY,
};

/** What a machine sends while its shot runs: nothing where its shots are imported. */
export function readingsOf(
  type: PreparationDeviceType | null | undefined,
): readonly MachineReading[] {
  return (type && MACHINE_CAPABILITIES[type]?.live) ?? [];
}

/** Whether the app stops the shot of a brew at its machine, or follows it to its own end. */
export function endsShot(
  type: PreparationDeviceType | undefined,
  connected: boolean,
): boolean {
  const machine = type && MACHINE_CAPABILITIES[type];
  return (
    !!machine &&
    (connected || machine.reconnects) &&
    (machine.stoppedByApp || machine.reportsShot)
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
