import {
  BARISTA_SERIES,
  BREW_FORM,
  STORED_BREW,
  type BrewMode,
} from './brew-modes';
import type { BrewParts, BrewPartsListener } from './brew-parts';
import type { BrewSession, BrewState } from './brew-session';
import type { StartCause } from './rules/start-rules';
import type { SessionClock } from './session-clock';

/** What only the old form needs of a brew session. The file goes with that form. */

const NEW_BREW: BrewMode = { ...BREW_FORM, stopWeight: 'heldAtStart' };
const EDITED_BREW: BrewMode = { ...STORED_BREW, stopWeight: 'heldAtStart' };

/**
 * That of the old form, which learns only from its inputs what page it serves. The weight at
 * which a shot ends is typed there while the coffee flows, so that of the start counts.
 */
export function modeOfFormerForm(page: {
  readonly barista: boolean;
  readonly edits: boolean;
}): BrewMode {
  if (page.barista) {
    return BARISTA_SERIES;
  }
  return page.edits ? EDITED_BREW : NEW_BREW;
}

/** Where a brew stands: what it has by then is no part of that. */
export type BrewStand =
  | Exclude<BrewState, { readonly phase: 'done' | 'running' }>
  | { readonly phase: 'running'; readonly startedBy: StartCause }
  | { readonly phase: 'done' };

/** What a session cannot do yet. The old form does it by itself, with the parts of the session. */
type StillInForm =
  | 'endForSaving'
  | 'enterTime'
  | 'events$'
  | 'load'
  | 'offers'
  | 'press'
  | 'shotSoFar'
  | 'state';

/** What the old form still does of running a brew: the session tells it when. */
export type FormerForm = BrewPartsListener;

/** The session as the old form has it: what it lends out goes into it step by step. */
export interface FormerFormSession extends Omit<BrewSession, StillInForm> {
  readonly mode: BrewMode;
  /** The timer of the old form shows a time in it that was taken over from the last brew. */
  readonly clock: SessionClock;
  readonly parts: BrewParts;
  /** From then on it hears what its brew has to do. */
  follow(form: FormerForm): void;
  /** Does what one tap sets off as a pass. */
  pass<T>(work: () => T): T;
  enter(stand: BrewStand): void;
  /** From the start of the brew to its stop: the clock runs, or is about to. */
  records(): boolean;
  /** It waits for a shot that somebody starts at its machine; the clock runs already. */
  awaitsShot(): boolean;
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
  /** To call as the form begins to close: the timer of the scale stops then, not once it is gone. */
  leave(): void;
}
