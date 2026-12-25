import {
  BARISTA_SERIES,
  BREW_FORM,
  STORED_BREW,
  type BrewMode,
} from './brew-modes';
import type { BrewParts, BrewPartsListener } from './brew-parts';
import type { BrewProgress } from './brew-progress';
import type { BrewSession } from './brew-session';
import type { SessionClock } from './session-clock';

/** What only the old form needs of a brew session. The file goes with that form. */

const NEW_BREW: BrewMode = {
  ...BREW_FORM,
  stopWeight: 'heldAtStart',
  tellsOfDevices: false,
};
const EDITED_BREW: BrewMode = { ...NEW_BREW, stored: STORED_BREW.stored };
const SERIES: BrewMode = { ...BARISTA_SERIES, tellsOfDevices: false };

/**
 * That of the old form, which learns only from its inputs what page it serves. The weight at
 * which a shot ends is typed there while the coffee flows, so that of the start counts.
 */
export function modeOfFormerForm(page: {
  readonly barista: boolean;
  readonly edits: boolean;
}): BrewMode {
  if (page.barista) {
    return SERIES;
  }
  return page.edits ? EDITED_BREW : NEW_BREW;
}

/** What a session cannot do yet. The old form does it by itself, with the parts of the session. */
type StillInForm =
  'endForSaving' | 'enterTime' | 'load' | 'offers' | 'press' | 'shotSoFar';

/** What the old form still does of running a brew: the session tells it when. */
export type FormerForm = BrewPartsListener;

/** The session as the old form has it: what it lends out goes into it step by step. */
export interface FormerFormSession extends Omit<BrewSession, StillInForm> {
  readonly mode: BrewMode;
  /** The timer of the old form shows a time in it that was taken over from the last brew. */
  readonly clock: SessionClock;
  readonly parts: BrewParts;
  /** The old form says there what happens to the brew, as long as that is done by it. */
  readonly progress: BrewProgress;
  /**
   * From then on it hears what its brew has to do, until the returned function is called. What the
   * user has to know it hears also after that.
   */
  follow(form: FormerForm): () => void;
  ignoreWeight(ignored: boolean): void;
  /** Until its first start, wait or reset a stored brew is as it was stored, and no device has a part in it. */
  isAsStored(): boolean;
  /** Somebody has started, stopped or set the clock: its ticks the session hears by itself. */
  timeChanged(): void;
  /**
   * To call once the form has filled itself in. A stored brew leaves the devices alone. Resolves
   * whether the brew is still there then.
   */
  open(): Promise<boolean>;
  /**
   * To call as the form begins to close, for good: the timer of the scale stops then, not once the
   * form is gone. A stop is none of that, as the brew can go on.
   */
  leave(): void;
}
