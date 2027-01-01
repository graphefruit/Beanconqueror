import type { FieldView } from '../../../../stores/brews/field-view';
import type { ChoiceView } from './choice-view';

/** A bean of a brew with what is weighed of it. */
export interface BeanRow {
  readonly choice: ChoiceView;
  /** In the order of the work, before grinding and after it; those that the brew has. */
  readonly amounts: readonly FieldView[];
}

/** What stands below the beans of a brew. */
export interface BeanSums {
  /** Of several beans: what they add up to, as it is shown; "–" for nothing. */
  readonly together?: readonly {
    readonly name: string;
    readonly text: string;
  }[];
  /** "2 g lost in the grinder", or what the two weights are. */
  readonly grinding?: string;
}

/** What a brew is made with, each to be chosen in a row of its own. */
export interface BrewChoices {
  readonly beans: readonly BeanRow[];
  readonly sums: BeanSums;
  readonly method: ChoiceView;
  /** Left out where the brew has no such field, unless it is missing. */
  readonly mill?: ChoiceView;
}
