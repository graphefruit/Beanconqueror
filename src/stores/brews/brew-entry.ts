import type { Shot } from '../../brew-session/brew-session';
import type { ClockTime } from '../../brew-session/rules/timer-status';
import type { BrewFlow } from '../../classes/brew/brewFlow';
import type { IBrew } from '../../interfaces/brew/iBrew';
import type { IBrewCoordinates } from '../../interfaces/brew/iBrewCoordinates';
import type { IPreparationDeviceBrew } from '../../interfaces/brew/iPreparationDeviceBrew';
import type { ReferenceOption } from '../graphs/reference-choice-rules';
import type { PhotoOwner } from '../photo-rules';
import type { StartStop } from '../preparations/stop-weight-rules';
import type { BrewDraft, DraftField, FieldContent } from './brew-draft';
import type { BrewReminders } from './reminder-rules';

/**
 * One brew as a screen holds it, as plain data. What is typed or taken over, what is
 * measured and what is corrected afterwards are three layers that lie over each other, and
 * none overwrites another. The entry holds the first and the last; the one between them is
 * the brew session's. So a reset or an undo has nothing to repair.
 */

export interface Correction {
  readonly content: FieldContent;
  /** As in the draft: typed, or handed over by a device. */
  readonly by: 'own' | 'measured';
}

/** What somebody has corrected in the result of a shot; it covers what was measured. */
export type Corrections = Readonly<Partial<Record<DraftField, Correction>>>;

/** The curve that a brew is drawn against. */
export type ChosenReference =
  | (Pick<ReferenceOption, 'kind' | 'uuid' | 'name' | 'at' | 'seconds'> & {
      readonly grams: number;
    })
  /**
   * One that came with a link and belongs to this brew alone. A stored brew has it in a
   * file beside its own, so `flow` is left out there.
   */
  | { readonly kind: 'imported'; readonly flow?: BrewFlow };

/** A bean, method or grinder of an earlier brew that a new one has to begin without. */
export interface LeftOut {
  readonly of: 'bean_type' | 'method_of_preparation' | 'mill';
  /** Empty once it was deleted, as nobody knows the name any more. */
  readonly name: string;
  /** Left out of an open bean, which does not come without the others of its blend. */
  readonly gone?: 'archived' | 'deleted';
}

export interface BrewEntry {
  /** One for every try to save, so that none leaves a file behind. */
  readonly uuid: string;
  /** What was typed, taken over or handed over by a device. */
  readonly draft: BrewDraft;
  readonly corrected: Corrections;
  /** What is chosen at the machine, whole, also while that is out of reach. */
  readonly machine?: IPreparationDeviceBrew;
  /** The same for the machine of another method; it comes back with that. */
  readonly aside?: IPreparationDeviceBrew;
  /**
   * Where the weight comes from that the machine is stopped at: 'own' was typed, and 'form' is
   * that of the brew that is repeated or edited. These stay when bean, method or program
   * change, the others go with them.
   */
  readonly stopFrom?: 'own' | StartStop['from'] | 'form';
  /** The same for the machine that is set aside. */
  readonly asideStopFrom?: BrewEntry['stopFrom'];
  /** What the last choice has changed besides the draft, as long as that tells of it. */
  readonly changed?: UndoStep;
  /** Grams that the webhook stops at. */
  readonly webhookGrams?: number;
  /** One of the two cups stands on the scale. Stored nowhere. */
  readonly oneOfTwoCups: boolean;
  /** The time that somebody set for the brew, in unix seconds. */
  readonly at?: number;
  /** The one object in here that is changed in place, the same from opening to saving. */
  readonly photos: PhotoOwner;
  readonly reference?: ChosenReference;
  readonly place?: IBrewCoordinates;
  /**
   * What the app says in the brew. Left out of a stored one as long as nobody changes it: that
   * keeps what it has, also what this version cannot read.
   */
  readonly reminders?: BrewReminders;
  /** Left out as long as nobody has changed them: a stored brew can have them already. */
  readonly favourite?: boolean;
  readonly best?: boolean;
  readonly leftOut: readonly LeftOut[];
  /** The brew that is edited; without the path of its curve once it is recorded anew. */
  readonly stored?: IBrew;
  /**
   * Its stored shot was thrown away. What it has at its machine is what it was made with
   * until then, and for the next shot from then on.
   */
  readonly recordedAnew?: boolean;
}

/**
 * What an action has found and what it has left. Entries are never changed in place, so
 * this is all that an undo needs.
 */
export interface UndoStep {
  readonly before: BrewEntry;
  readonly after: BrewEntry;
  /**
   * What lay in the brew session: a shot, or only a time typed before the start. An action
   * that has left the session alone has neither.
   */
  readonly shot?: Shot;
  readonly time?: ClockTime;
}
