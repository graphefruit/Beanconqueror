import type { Sentence } from '../../../interfaces/i18n/sentence';
import type { ChangedOf } from '../../../stores/brews/changed-value-rules';

/** What the last choice in a brew has changed, in the words of its sheet. */
export interface ChangeView {
  /** "Preparation changed". */
  readonly title: string;
  readonly chosen: ChosenNames;
  /** What becomes of the machines. */
  readonly machines: readonly string[];
  readonly rows: readonly ChangedRow[];
  readonly kept: readonly KeptRow[];
  /** Where the new values come from, or why there is none; '' where there is nothing to say. */
  readonly from: Sentence;
  /** What a shot keeps that is only put right; '' for a brew that is still to come. */
  readonly stays: string;
}

export interface ChosenNames {
  readonly now: string;
  /** None for the first one, or where nobody knows what was there. */
  readonly before?: string;
}

export interface ChangedRow {
  /** A value of the brew, or what its machine is to run. */
  readonly of: ChangedOf | 'program';
  readonly name: string;
  readonly before: Sentence;
  /** A value, or a word where there is none any more. */
  readonly now: Sentence;
  /** A word stands there, as there is no value any more. */
  readonly isGone: boolean;
  /** All of it as a screen reader says it. */
  readonly said: string;
}

/** What somebody has entered, and what the choice would have brought. */
export interface KeptRow {
  readonly of: ChangedOf;
  readonly name: string;
  /** A word for nothing, or for a weight that stops nothing. */
  readonly value: Sentence;
  /** It is a grind size for another grinder: "yours · for Niche Zero". */
  readonly hint?: string;
  /** The key that takes the other value over, and what is said once it was pressed. */
  readonly take?: { readonly text: Sentence; readonly taken: string };
}
