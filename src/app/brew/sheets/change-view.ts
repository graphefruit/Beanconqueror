import type { Sentence } from '../../../interfaces/i18n/sentence';
import type { ChangedOf } from '../../../stores/brews/changed-value-rules';
import type { ListPicture } from '../../../stores/core/list-picture';

/** What the last choice in a brew has changed, in the words of its sheet. */
export interface ChangeView {
  /** "Preparation changed". */
  readonly title: string;
  /** What becomes of the machines, and what a shot keeps. */
  readonly besides: readonly string[];
  /** What was chosen, and a grinder that came along with it. */
  readonly tiles: readonly ChangeTile[];
  /** Where the new values come from, or why there is none; '' where there is nothing to say. */
  readonly from: Sentence;
  /** It leads the others, as it is set first; one in words stands among them. */
  readonly grind?: ChangedRow;
  readonly rows: readonly ChangedRow[];
  readonly kept: readonly KeptRow[];
}

export interface ChangeTile {
  readonly picture: ListPicture;
  /** The roast degree of a bean, which its picture shows. */
  readonly roast?: number;
  readonly name: string;
  /** "instead of Espresso"; none for what has gone, or where nobody knows what was there. */
  readonly instead?: string;
}

export interface ChangedRow {
  readonly of: ChangedOf;
  readonly name: string;
  readonly before: Sentence;
  /** A value, or a word where there is none any more. */
  readonly now: Sentence;
  /** Names or a note, which take more room than a number. */
  readonly isInWords: boolean;
  /** All of it as a screen reader says it. */
  readonly said: string;
}

/** What somebody has entered, and what the choice would have brought. */
export interface KeptRow {
  readonly of: ChangedOf;
  readonly name: string;
  /** "Dose 18 g stays". */
  readonly text: Sentence;
  /** "yours". */
  readonly by: string;
  /** It is a grind size for another grinder, as `by` says. */
  readonly isForAnother: boolean;
  /** The key that takes the other value over, and what is said once it was pressed. */
  readonly take?: { readonly text: Sentence; readonly taken: string };
}
