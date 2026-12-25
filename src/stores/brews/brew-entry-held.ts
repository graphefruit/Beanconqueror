import type { MachineTold } from '../../app/brew/machines/machine-face';
import type { LoadedShot, Shot } from '../../brew-session/brew-session';
import type { ClockTime } from '../../brew-session/rules/timer-status';
import type { ChoiceSources } from './brew-choice-rules';
import type { BrewDraft } from './brew-draft';
import type { UndoStep } from './brew-entry';
import type { OpenedEntry, OpenSources } from './brew-entry-open-rules';
import type { ShotNow } from './brew-entry-rules';
import type { TargetFacts } from './brew-target-rules';
import type { FieldWriting } from './field-text-rules';
import type { CountedGrind } from './grind-step-rules';
import type { MachineSources } from './machine-choice-rules';

/**
 * A brew as its form holds it from opening to closing, as plain data: the entry, and what goes
 * along with it and is no value of the brew. Time and shot lie in the brew session.
 */

/** What can be taken back, by what was done. The last choice lies in the entry itself. */
export interface Undos {
  /** A shot that was thrown away, with the import that went with it. */
  readonly reset?: UndoStep & { readonly imported?: UndoStep };
  /** A shot that was taken over from the machine, as long as it lies there. */
  readonly imported?: UndoStep;
  /** The values that were filled in, after "Empty". */
  readonly emptied?: UndoStep;
  /** A brew that was given up for a new one. */
  readonly anew?: UndoStep & { readonly held: HeldEntry };
}

export interface HeldEntry extends Pick<
  OpenedEntry,
  'entry' | 'opened' | 'from' | 'fromArchive'
> {
  /** When it was put aside as a draft, in unix seconds. */
  readonly keptAt?: number;
  readonly undos: Undos;
  /** The shot is over, until it is thrown away or goes on. */
  readonly isOver: boolean;
  /** The machine does not have any more what the brew was to begin with there. */
  readonly isChoiceGone: boolean;
  /** The last step of the grind size, for the next one. */
  readonly counted?: CountedGrind;
  /** As it was before a choice that nobody has been told of yet, see `isUntold()`. */
  readonly untold?: BrewDraft;
}

/** What has to go into the brew session. */
export type InSession =
  | { readonly shot: LoadedShot }
  /** Nothing but this time is to lie there, as if it had been typed before the start: a shot goes. */
  | { readonly time: ClockTime }
  /** Typed now; a shot that lies there keeps the rest. */
  | { readonly typed: ClockTime };

/** What a brew becomes; without `session` that stays as it is. */
export interface NextHeld {
  readonly held: HeldEntry;
  readonly session?: InSession;
}

/** What the rules for a brew in its form ask of all that is stored, and of its machine. */
export interface AskedSources
  extends
    Pick<MachineSources, 'faces' | 'brewsOf'>,
    Pick<TargetFacts, 'webhook'>,
    Pick<OpenSources, 'curveOf'> {
  readonly choice: ChoiceSources;
  /** What the machine of the method has told by now. */
  readonly told: MachineTold;
  readonly writing: Omit<FieldWriting, 'grindScale'>;
}

/** The same with what the session has at the moment of a change. */
export interface HeldSources extends AskedSources {
  /** Where the shot stands; its time always is that of the clock. */
  readonly now: ShotNow;
  /** The one that lies there. */
  readonly shot?: Shot;
}
