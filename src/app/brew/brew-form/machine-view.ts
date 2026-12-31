import type { BrewBarLabel } from '../../../interfaces/brew/brew-bar';
import type { BrewEntry } from '../../../stores/brews/brew-entry';
import type { DeviceWords } from '../../../stores/brews/device-text';
import type {
  MachineFace,
  MachineFacts,
  MachineLine,
} from '../machines/machine-face';
import { MACHINE_FACES } from '../machines/machine-faces';

/** What the machine of a brew shows in the form, each left out where it shows nothing. */
export interface MachineView {
  readonly line?: MachineLine;
  /** Of the live view: "Sanremo YOU · P1". */
  readonly title?: string;
  /** "Start P1". */
  readonly startLabel?: BrewBarLabel;
}

/**
 * By the kind of machine that the brew has chosen something at, which can be another one than its
 * method has by now.
 */
export function machineView(
  { machine }: Pick<BrewEntry, 'machine'>,
  at: MachineFacts,
  words: DeviceWords,
): MachineView {
  const face = MACHINE_FACES[machine?.type as keyof typeof MACHINE_FACES] as
    Partial<MachineFace<unknown>> | undefined;
  const params: unknown = machine?.params;
  const line = face?.line?.(params, at, words);
  const title = face?.title?.(params, at, words);
  const startLabel = face?.startWord?.(params, at);
  return {
    ...(line && { line }),
    ...(title && { title }),
    ...(startLabel && { startLabel }),
  };
}
