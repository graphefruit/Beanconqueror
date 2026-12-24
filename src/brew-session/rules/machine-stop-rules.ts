import type { MachineStopCause } from '../machines/brew-machine';
import { SWAY } from './flow-rules';
import { isStoppedWhenDry, type ChosenMachine } from './machine-capabilities';
import type { AcceptedWeight } from './weight-filter';

/** What stops a brew. */
export type StopCause =
  /** A tap on "Done", also with two fingers where VoiceOver is on. */
  | 'button'
  /** It is saved while it runs. */
  | 'saving'
  /** The button of its scale. */
  | 'scaleButton'
  /** The app has told the machine to stop at the weight. */
  | 'weightReached'
  /** Nothing flows onto the scale any more. */
  | 'flowEnded'
  | 'pressureEnded'
  /** The machine tells that its shot is over. */
  | 'machineEnded'
  /** A Xenia was found only now, whose scripts would run in the middle of the brew. */
  | 'machineCame';

/** A weight of the brew beside the one that the scale said. */
export interface SeenWeight extends AcceptedWeight {
  /** Milliseconds of the clock of the brew. */
  readonly unixTime: number;
  /** Another one where the brew has refused or ignored it. */
  readonly reported: number;
}

/** What a coffee is judged by that ends its brew. */
export interface DryCoffee {
  /** Those of the brew, the last one last. */
  readonly weights: readonly SeenWeight[];
  /** The g/s from which on the settings call it dry. */
  readonly minFlow: number;
  /** The shot is to be stopped at a weight. */
  readonly hasTarget: boolean;
}

/** So long nothing may have come into the cup. */
const STILL_MS = 1000;
/**
 * So long the scale has to have shown nothing but coffee. What was refused, put on
 * it or taken off stays in the smoothed weights for a while, and so in the flow.
 */
const UNDISTURBED_MS = 3000;
/** A scale that is there sends more often, also a slow one. */
const MOST_BETWEEN_MS = 1500;

/**
 * Whether the weights show by themselves that no coffee flows any more. The flow
 * that ends a brew is as low when the cup is lifted or the scale tared, once
 * something is off it again, and where the brew takes no weight over any more, as
 * after a gap in which much has flowed. None of this may stop a machine.
 */
export function hasRunDry({
  weights,
  minFlow,
}: Omit<DryCoffee, 'hasTarget'>): boolean {
  const last = weights.at(-1);
  let next = last;
  for (let i = weights.length - 1; i >= 0; i--) {
    const seen = weights[i];
    const { weight, reported, unixTime } = seen;
    const before = last.unixTime - unixTime;
    const isUndisturbed =
      reported === weight &&
      weight <= last.weight + SWAY &&
      next.unixTime - unixTime <= MOST_BETWEEN_MS;
    const isStill = before > STILL_MS || weight >= last.weight - minFlow - SWAY;
    if (!isUndisturbed || !isStill) {
      return false;
    }
    if (before >= UNDISTURBED_MS) {
      return true;
    }
    next = seen;
  }
  return false;
}

/**
 * What a machine is told once this has stopped its brew; null where it is told
 * nothing, as it stands or was told to stop already. The fall of the pressure
 * stops none: a script can make a pause without any, which a stop would turn
 * into its end.
 */
export function machineStopFor(
  cause: StopCause,
  machine: ChosenMachine | undefined,
  coffee: DryCoffee,
): MachineStopCause | null {
  switch (cause) {
    case 'button':
    case 'saving':
    case 'scaleButton':
      return 'brewOver';
    case 'flowEnded':
      return isStoppedWhenDry(machine, coffee.hasTarget) && hasRunDry(coffee)
        ? 'ranDry'
        : null;
    default:
      return null;
  }
}
