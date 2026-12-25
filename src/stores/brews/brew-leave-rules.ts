import { isEqual } from 'lodash';

import type { BrewState } from '../../brew-session/brew-session';
import type { KeptEntry } from './brew-entry-open-rules';
import { isBegun, isOther } from './brew-entry-rules';
import { isUnderWay } from './field-use-rules';

/**
 * What becomes of a brew whose form is left without saving it, as pure functions. One that has
 * not started waits as the draft for the next "+". A shot cannot wait, so it is asked for before
 * it is lost. Nobody is asked where nothing would be lost.
 */

export type WayOut =
  /** With ✕, back or Escape. */
  | 'close'
  /** On to a page, which would open below the form. */
  | 'page';

/** What is known of a brew at that moment. */
export interface LeftBrew {
  readonly phase: BrewState['phase'];
  /** As it would be put aside now. */
  readonly brew: KeptEntry;
  /** A stored brew is another one by now. Its results lie in the session, so that has to say it. */
  readonly isChanged: boolean;
  /** As it was taken up, where it was the draft; its photos are a copy, see `asOpened()`. */
  readonly takenUp?: KeptEntry;
  /** What waits for the next "+", this brew or another one. */
  readonly draft?: KeptEntry;
}

export type LeaveQuestion =
  /** Whether it is to wait as the draft, in the place of the brew that waits now. */
  | { readonly about: 'draft'; readonly replaces?: KeptEntry }
  /** Whether it is to be thrown away: what is recorded, what was recorded, what was changed. */
  | {
      readonly about: 'recording' | 'newRecording' | 'shot' | 'changes';
    };

export type Leaving =
  /** Nothing of it would be lost. */
  | 'closes'
  /** The same, and it was the draft: nothing is left in it to wait for the next "+". */
  | 'drops'
  /** It becomes the draft, and nobody is asked. */
  | 'keeps'
  /** Not as long as the brew is under way. */
  | 'stays'
  | LeaveQuestion;

export function leavingOf(way: WayOut, left: LeftBrew): Leaving {
  const { phase, brew, isChanged } = left;
  const isStored = brew.entry.stored !== undefined;
  if (way === 'page' && isUnderWay({ phase })) {
    return 'stays';
  }
  if (phase === 'running') {
    return { about: isStored ? 'newRecording' : 'recording' };
  }
  if (isStored) {
    return isChanged ? { about: 'changes' } : 'closes';
  }
  return phase === 'done' ? { about: 'shot' } : leavingBeforeStart(way, left);
}

function leavingBeforeStart(
  way: WayOut,
  { brew, takenUp, draft }: LeftBrew,
): Leaving {
  const isDraft = draft?.entry.uuid === brew.entry.uuid;
  if (!hasBegun(brew)) {
    return isDraft ? 'drops' : 'closes';
  }
  if (isDraft && takenUp && !isOtherDraft(brew, takenUp)) {
    return 'closes';
  }
  const replaces = isDraft ? undefined : draft;
  if (way === 'page' && !replaces) {
    return 'keeps';
  }
  return { about: 'draft', ...(replaces && { replaces }) };
}

/** By the draft and not by the clock, which counts in a wait for the machine as well. */
function hasBegun({ entry, opened, time, undo }: KeptEntry): boolean {
  return isBegun(entry, opened, { measured: { time }, undo });
}

function isOtherDraft(now: KeptEntry, before: KeptEntry): boolean {
  const then = ({ entry, time }: KeptEntry) => ({ entry, measured: { time } });
  return (
    isOther(then(now), then(withAnswerOf(now, before))) ||
    now.undo?.shot !== before.undo?.shot
  );
}

/** With what the machine has told since, as long as nobody has chosen anything there. */
function withAnswerOf(now: KeptEntry, before: KeptEntry): KeptEntry {
  const isUntouched = [now, before].every(({ entry, opened }) =>
    isEqual(entry.machine, opened.machine),
  );
  const { machine } = now.entry;
  return isUntouched
    ? { ...before, entry: { ...before.entry, machine } }
    : before;
}
