import type { ListPicture } from '../../../../stores/core/list-picture';

/** What a brew cannot begin without. */
export type ChoiceKind = 'bean' | 'method' | 'mill';

/** A part of the quiet line below a name. */
export interface ChoiceNote {
  readonly text: string;
  /** Nearly empty, or not enough for the brew. */
  readonly tone?: 'low' | 'warn';
  /** Something is waited for. */
  readonly isBusy?: boolean;
}

/** A bean, the method or the grinder of a brew, as its row shows it. */
export interface ChoiceView {
  readonly kind: ChoiceKind;
  /** What it is, "Bean 1 of 2". */
  readonly sort: string;
  /** Its name, or what a tap leads to where there is none. */
  readonly name: string;
  /** What stands below the name, its parts behind each other. */
  readonly notes: readonly ChoiceNote[];
  readonly picture: ListPicture;
  /** The degree of roast of a bean without a photo, 0 for none. */
  readonly roast?: number;
  /** One of several can be chosen, or one has to be set up first. */
  readonly state: 'chosen' | 'missing' | 'noneYet';
  /** The last choice has brought it along, and nobody has chosen it since. */
  readonly fresh?: boolean;
}
