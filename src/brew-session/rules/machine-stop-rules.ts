import { isPressed } from '../../stores/brews/shot-end-rules';
import { SWAY } from './flow-rules';
import {
  isStoppedWhenDry,
  isStoppedWhenPressureFalls,
  type ChosenMachine,
} from './machine-capabilities';
import type { SeenWeight } from './weight-filter';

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

/**
 * Why the app stops a shot at its machine: its weight is reached, its coffee has
 * stopped flowing before that, or the brew is over.
 */
export type MachineStopCause = 'weightReached' | 'ranDry' | 'brewOver';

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
/** And none that goes on is suddenly so many times as slow as in the seconds before. */
const MOST_TIMES_SLOWER = 3;
const SECONDS_BEFORE_MS = 2000;

/**
 * Whether the weights show by themselves that no coffee flows any more. The flow
 * that ends a brew is as low when the cup is lifted or the scale tared, once
 * something is off it again, and where the brew takes no weight over any more, as
 * after a gap in which much has flowed. None of this may stop a machine, nor may
 * what a scale says that has only just come back.
 *
 * In a pause, often of no more than a second, the scale was held up, and what it says
 * first after that can be older. Or it reports only what changes and had nothing to say.
 * Such a pause counts for no time: the coffee has to have been still before it, too.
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
    const untilThen = weights.slice(0, i + 1);
    if (!isPause(between, untilThen)) {
      before += between;
    } else if (!fellSilent(untilThen)) {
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

/** Whether a scale that goes on would have said more in so many milliseconds after these weights. */
function isPause(ms: number, weights: readonly SeenWeight[]): boolean {
  const { unixTime: last } = weights.at(-1);
  const lately = weights.filter(
    ({ unixTime }) => last - unixTime <= SECONDS_BEFORE_MS,
  );
  const gaps = lately
    .slice(1)
    .map(({ unixTime }, i) => unixTime - lately[i].unixTime);
  return (
    ms > MOST_BETWEEN_MS ||
    (gaps.length > 0 && ms > MOST_TIMES_SLOWER * Math.max(...gaps))
  );
}

/**
 * Whether the scale had nothing more to say after the last of these weights. It comes to
 * that bit by bit, as the last drips change less and less: in the second before, it says
 * not even a third of what is usual. One that is held up has gone on until then, which is
 * more than that also in a slow shot.
 */
function fellSilent(weights: readonly SeenWeight[]): boolean {
  const { unixTime: last } = weights.at(-1);
  const lately = weights.filter(({ unixTime }) => last - unixTime < STILL_MS);
  const seconds = new Set(
    weights.map(({ unixTime }) => Math.floor(unixTime / 1000)),
  );
  return lately.length < weights.length / seconds.size / 3;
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
