import type { MachineStopCause } from '../machines/brew-machine';
import { isStoppedWhenDry, type ChosenMachine } from './machine-capabilities';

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
 * What a machine is told once this has stopped its brew; null where it is told
 * nothing, as it stands or was told to stop already. The fall of the pressure
 * stops none: a script can make a pause without any, which a stop would turn
 * into its end.
 */
export function machineStopFor(
  cause: StopCause,
  machine: ChosenMachine | undefined,
): MachineStopCause | null {
  switch (cause) {
    case 'button':
    case 'saving':
    case 'scaleButton':
      return 'brewOver';
    case 'flowEnded':
      return isStoppedWhenDry(machine) ? 'brewOver' : null;
    default:
      return null;
  }
}
