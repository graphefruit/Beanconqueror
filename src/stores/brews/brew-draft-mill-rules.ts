import { BurrMill, takenBurr } from '../mills/burr-rules';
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

type MillValues = Readonly<Pick<DraftValues, 'mill' | 'mill_burr'>>;

/** The burrs a brew is ground with: those it names, else those in its grinder. */
export function burrOf(
  { mill, mill_burr }: MillValues,
  { index, openMill }: MillSources,
): string | undefined {
  if (mill_burr) {
    return mill_burr;
  }
  const open = openMill(mill);
  return open && burrInMill(open, index);
}

/**
 * The grinder of an earlier brew, unless it is archived. A new brew gets it
 * with the burrs that are in it now, a repeated one with those of the brew it
 * repeats.
 */
export function takenMill(
  { mill, mill_burr }: MillValues,
  entry: 'new' | 'repeat',
  { index, openMill }: MillSources,
): MillValues | undefined {
  const open = openMill(mill);
  return (
    open && {
      mill,
      mill_burr:
        entry === 'new'
          ? burrInMill(open, index)
          : takenBurr(open, { mill_burr }),
    }
  );
}
