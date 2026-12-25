import type { ChosenView } from './chosen-view';
import type { PlateNumber } from './recipe-view';

/** What the plate shows of the grind size of a brew, as plain data. */

/** One that this bean was ground at before. */
export interface EarlierGrind {
  /** Its number alone, or its words. */
  readonly text: string;
  /** With what it is counted in, as a screen reader says it. */
  readonly said: string;
  /** As it is stored, for `Told`. */
  readonly stored: string;
}

/** What the grind size of a brew can be compared with, and set to by one tap. */
export interface EarlierGrinds {
  /** Those of the last brews with this bean, the newest first, without the one that is set. */
  readonly last: readonly EarlierGrind[];
  /** The one that is set comes from another bean, and there is none of this one to take. */
  readonly isOfOtherBean: boolean;
}

export interface GrindView extends EarlierGrinds {
  readonly size: PlateNumber;
  /** The longest that a step from here makes of it, for which its place is wide enough at any time. */
  readonly widest?: string;
  /**
   * What the text has behind its number, " clicks", where no scale of the grinder says that: it
   * goes along with what is typed there.
   */
  readonly ownUnit?: string;
  /** Left out where the brew has no such field. */
  readonly mill?: ChosenView;
  /** What to look at, in the place of the earlier ones: "yours · for Niche Zero". */
  readonly hint?: string;
  /** What a step leads to, as it is said; left out where there is none. */
  readonly finer?: string;
  readonly coarser?: string;
}
