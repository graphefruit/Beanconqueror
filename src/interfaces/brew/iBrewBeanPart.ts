/**
 * A part of the dose of a brew made with more than one bean. A brew keeps its
 * first bean in `bean` and its total dose in `grind_weight` and
 * `bean_weight_in`, so that versions without parts read it right.
 */
export interface IBrewBeanPart {
  /** Uuid of the bean; '' when the bean is gone or not chosen yet. */
  bean: string;
  /** Grams of this bean in `grind_weight` of the brew. */
  grind_weight: number;
  /** Grams of this bean in `bean_weight_in`, if the brew has one. */
  bean_weight_in?: number;
}
