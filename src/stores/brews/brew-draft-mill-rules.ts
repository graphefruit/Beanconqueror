import { BurrMill } from '../mills/burr-rules';
import { DraftValues } from './brew-draft';
import { PrefillIndex } from './brew-prefill-index';
import { burrInMill } from './prefill-rules';

/** The grinder and the burrs of a brew while it is prepared, as pure functions. */

/** Where grinders and earlier brews are looked up. */
export interface MillSources {
  /** The index of the stored brews; it is only asked for when it decides. */
  readonly index: () => PrefillIndex;
  /** Finds a grinder that is stored and not archived. */
  readonly openMill: (uuid: string) => BurrMill | undefined;
}

/** The burrs a brew is ground with: those it names, else those in its grinder. */
export function burrOf(
  { mill, mill_burr }: Readonly<Pick<DraftValues, 'mill' | 'mill_burr'>>,
  { index, openMill }: MillSources,
): string | undefined {
  if (mill_burr) {
    return mill_burr;
  }
  const open = openMill(mill);
  return open && burrInMill(open, index);
}
