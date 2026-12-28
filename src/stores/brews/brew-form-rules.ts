import { PreparationDeviceBrew } from '../../classes/brew/preparationDeviceBrew';
import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import { IPreparationDeviceBrew } from '../../interfaces/brew/iPreparationDeviceBrew';
import type { IXeniaParams } from '../../interfaces/preparationDevices/iXeniaParams';
import { deviceParams } from '../preparations/preparation-device-rules';

/**
 * Whether a brew form holds input of the user. The form fills itself while
 * it opens (last brew, preparation device, graph), so its state once loaded
 * is the start. Coordinates arrive later from GPS and are no input.
 */
export interface BrewFormState {
  readonly data: string;
  readonly flowPoints: number;
}

interface FlowProfile {
  readonly weight?: readonly unknown[];
  readonly pressureFlow?: readonly unknown[];
  readonly temperatureFlow?: readonly unknown[];
}

/** How many values the brew graph holds. */
export function flowPoints(flow?: FlowProfile): number {
  return (
    (flow?.weight?.length ?? 0) +
    (flow?.pressureFlow?.length ?? 0) +
    (flow?.temperatureFlow?.length ?? 0)
  );
}

export function brewFormState(brew: object, flow?: FlowProfile): BrewFormState {
  return {
    data: JSON.stringify({ ...brew, coordinates: undefined }),
    flowPoints: flowPoints(flow),
  };
}

export interface BrewFormActivity {
  readonly timerRunning: boolean;
  /** The user typed or chose something before the form had loaded. */
  readonly enteredWhileLoading: boolean;
}

/**
 * Input made while the form still loads is part of the start state, so it
 * counts by itself. A running timer is input even before its first second.
 */
export function brewFormChanged(
  start: BrewFormState | undefined,
  now: BrewFormState,
  activity: BrewFormActivity,
): boolean {
  if (activity.timerRunning || activity.enteredWhileLoading) {
    return true;
  }
  return (
    start !== undefined &&
    (start.data !== now.data || start.flowPoints !== now.flowPoints)
  );
}

/** The machine data of a brew form and the data it set aside. */
export interface FormMachine {
  readonly data: IPreparationDeviceBrew;
  readonly aside: IPreparationDeviceBrew | undefined;
}

/**
 * The machine data once the user chose a method with the machine `type`.
 * Data of another machine would be saved as if the brew had been made with
 * it, so it leaves the brew; it is set aside and comes back when a method
 * with that machine is chosen again, because in an edit it is what the brew
 * was made with.
 */
export function machineForMethod(
  current: IPreparationDeviceBrew | undefined,
  aside: IPreparationDeviceBrew | undefined,
  type: PreparationDeviceType | undefined,
): FormMachine {
  const machine = type ?? PreparationDeviceType.NONE;
  const own = current?.type ?? PreparationDeviceType.NONE;
  if (current && own === machine) {
    return { data: current, aside };
  }
  const kept = own === PreparationDeviceType.NONE ? aside : current;
  const data =
    aside && aside.type === machine ? aside : new PreparationDeviceBrew();
  return { data, aside: kept === data ? undefined : kept };
}

/** The scripts that a brew chooses at a Xenia, each by its number. */
export const CHOSEN_SCRIPTS = [
  'scriptStartId',
  'scriptAtFirstDripId',
  'scriptAtWeightReachedId',
] as const satisfies readonly (keyof IXeniaParams)[];

/** What the form writes into a brew for a Xenia. */
const CHOSEN_AT_XENIA = [
  ...CHOSEN_SCRIPTS,
  'scriptAtWeightReachedNumber',
  // Stored with such brews, but not declared.
  'brew_by_weight_active',
] as const satisfies readonly (keyof IXeniaParams | 'brew_by_weight_active')[];

/**
 * The machine data of a stored brew that is recorded anew on a Xenia. The form has written there
 * what was chosen for that, beside the settings of the machine the brew was made with before.
 */
export function recordedOnXenia({
  params,
}: IPreparationDeviceBrew): IPreparationDeviceBrew {
  const chosen = CHOSEN_AT_XENIA.filter((name) => params?.[name] !== undefined);
  return {
    type: PreparationDeviceType.XENIA,
    params: {
      ...deviceParams(PreparationDeviceType.XENIA),
      ...Object.fromEntries(chosen.map((name) => [name, params[name]])),
    },
  };
}
