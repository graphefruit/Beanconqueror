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

/** What the app can do with a machine, as far as its driver goes. */
export interface MachineCapabilities {
  readonly live: readonly MachineReading[];
  /** It tells that its shot began, also one that was started at the machine. */
  readonly reportsShot: boolean;
  /** Whether "Start" in the app starts its shot. */
  readonly startedByApp: (choice: MachineChoice) => boolean;
  readonly stoppedByApp: boolean;
  /** The app follows none of its shots and takes them over afterwards. */
  readonly importOnly: boolean;
}

const IMPORT_ONLY: MachineCapabilities = {
  live: [],
  reportsShot: false,
  startedByApp: () => false,
  stoppedByApp: false,
  importOnly: true,
};

export const MACHINE_CAPABILITIES: Readonly<
  Record<PreparationDeviceType, MachineCapabilities | null>
> = {
  [PreparationDeviceType.NONE]: null,
  [PreparationDeviceType.SANREMO_YOU]: {
    live: ['pressure', 'temperature', 'water'],
    reportsShot: true,
    startedByApp: ({ selectedMode }) => sanremoControls(selectedMode),
    stoppedByApp: true,
    importOnly: false,
  },
  // Ends each shot itself, by its profile.
  [PreparationDeviceType.METICULOUS]: {
    live: ['weight', 'flow', 'pressure'],
    reportsShot: true,
    startedByApp: ({ chosenProfileId }) => !!chosenProfileId,
    stoppedByApp: false,
    importOnly: false,
  },
  [PreparationDeviceType.XENIA]: {
    live: ['pressure', 'temperature'],
    reportsShot: false,
    startedByApp: ({ scriptStartId }) => scriptStartId > 0,
    stoppedByApp: true,
    importOnly: false,
  },
  // Its temperature counts only at the start: it drops while water leaves the boiler.
  [PreparationDeviceType.MOVE2]: {
    live: ['pressure'],
    reportsShot: false,
    startedByApp: () => true,
    stoppedByApp: true,
    importOnly: false,
  },
  [PreparationDeviceType.GAGGIUINO]: IMPORT_ONLY,
  [PreparationDeviceType.GAGGIMATE]: IMPORT_ONLY,
};

/** Whether the app stops a shot at this machine, or follows it to its own end. */
export function endsShot(type: PreparationDeviceType | undefined): boolean {
  const machine = type && MACHINE_CAPABILITIES[type];
  return !!machine && (machine.stoppedByApp || machine.reportsShot);
}
