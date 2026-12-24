import { isPressed } from '../../stores/brews/shot-end-rules';
import type { MachineStopCause } from '../machines/brew-machine';
import { SWAY } from './flow-rules';
import {
  isStoppedWhenDry,
  isStoppedWhenPressureFalls,
  type ChosenMachine,
} from './machine-capabilities';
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

/** What a brew has measured by the time something ends it. */
export interface BrewAtItsEnd {
  /** The last one last. */
  readonly weights: readonly SeenWeight[];
  /** Milliseconds in which the scale has told all that has happened on it, see ScaleLink. */
  readonly heardFor: number;
  /** The g/s from which on the settings call its coffee dry. */
  readonly minFlow: number;
  /** The shot is to be stopped at a weight. */
  readonly hasTarget: boolean;
  /** The last pressure; 0 where nothing measures one. */
  readonly bar: number;
}

/** So long nothing may have come into the cup. */
const STILL_MS = 1000;
/**
 * So long the scale has to have shown nothing but coffee. What was refused, put on
 * it or taken off stays in the smoothed weights for a while, and so in the flow.
 */
const UNDISTURBED_MS = 3000;
/** A scale that sends all the time does so more often, also a slow one. */
const MOST_BETWEEN_MS = 1500;
/** Nothing changes for so long without a pause only on a scale that sends all the time. */
const AT_REST_MS = 3000;
/** Grams, as an empty scale goes to and fro by a tenth. */
const AT_REST = 0.15;

/**
 * Whether the weights show by themselves that no coffee flows any more. The flow
 * that ends a brew is as low when the cup is lifted or the scale tared, once
 * something is off it again, and where the brew takes no weight over any more, as
 * after a gap in which much has flowed. None of this may stop a machine, nor may
 * what a scale says that has only just come back.
 *
 * A scale that sends all the time was held up in a pause, and what it says first after
 * it can be older than that. One that reports only what changes had nothing to say, so
 * the pause counts for no time: the coffee has to have been still before it, too.
 */
export function hasRunDry({
  weights,
  heardFor,
  minFlow,
}: Pick<BrewAtItsEnd, 'weights' | 'heardFor' | 'minFlow'>): boolean {
  if (heardFor < UNDISTURBED_MS) {
    return false;
  }
  const last = weights.at(-1);
  let next = last;
  /** Milliseconds up to the last weight, without the pauses. */
  let before = 0;
  for (let i = weights.length - 1; i >= 0; i--) {
    const seen = weights[i];
    const { weight, reported, unixTime } = seen;
    const between = next.unixTime - unixTime;
    if (between <= MOST_BETWEEN_MS) {
      before += between;
    } else if (sendsAllTheTime(weights)) {
      return false;
    }
    const isUndisturbed = reported === weight && weight <= last.weight + SWAY;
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

/** Whether the scale has once gone on saying the same, as before the first drip. */
function sendsAllTheTime(weights: readonly SeenWeight[]): boolean {
  let from = weights[0];
  let before = from;
  for (const seen of weights) {
    const isAtRest =
      Math.abs(seen.reported - from.reported) <= AT_REST &&
      seen.unixTime - before.unixTime <= MOST_BETWEEN_MS;
    if (!isAtRest) {
      from = seen;
    } else if (seen.unixTime - from.unixTime >= AT_REST_MS) {
      return true;
    }
    before = seen;
  }
  return false;
}

/**
 * What a machine is told once this has stopped its brew; null where it is told
 * nothing, as it stands or was told to stop already. Where the pressure is gone it
 * may only make a pause, which a stop would turn into its end. But at a high
 * threshold a script presses on after the fall, into a cup that nothing weighs.
 */
export function machineStopFor(
  cause: StopCause,
  machine: ChosenMachine | undefined,
  { bar, hasTarget, ...coffee }: BrewAtItsEnd,
): MachineStopCause | null {
  switch (cause) {
    case 'button':
    case 'saving':
    case 'scaleButton':
      return 'brewOver';
    case 'flowEnded':
      return isStoppedWhenDry(machine, hasTarget) && hasRunDry(coffee)
        ? 'ranDry'
        : null;
    case 'pressureEnded':
      return isStoppedWhenPressureFalls(machine) && isPressed(bar)
        ? 'brewOver'
        : null;
    default:
      return null;
  }
}
