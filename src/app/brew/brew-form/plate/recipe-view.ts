import type { TypedField } from '../../../../stores/brews/field-text-rules';
import type { FieldView } from '../../../../stores/brews/field-view';
import type { ValueText } from '../../../../stores/core/value-text';

/** What the plate shows of the recipe of a brew, as plain data. */

/** A number on the plate: a field of the brew, or the weight that ends the shot, which is none. */
export interface PlateNumber extends Pick<
  FieldView,
  'label' | 'text' | 'number' | 'unit' | 'unitSaid' | 'state' | 'fresh'
> {
  /** Without one, what is typed is where the brew is to lead to. */
  readonly field?: TypedField;
  /** The key of a shorter name, for a place without room for the whole one. */
  readonly short?: string;
  /** The key of the name of the button that takes it from the scale; none without one. */
  readonly fromScale?: string;
  /** For a moment after a tap on that button that had nothing to take: "0 g", or "–". */
  readonly scaleShows?: string;
  /** Another count with each weight that this button has taken, also with the same one again. */
  readonly taken?: number;
  /** Typed on the keyboard of words, as a grind size can be "2.4.7". */
  readonly inWords?: boolean;
  /** Below it stands its unit, "clicks", in the place of the name, which is only read out. */
  readonly isNamedByUnit?: boolean;
}

/** What a brew takes, where that leads to, and how warm its water is. */
export interface RecipeView {
  /** Each is left out where the brew has no such field. */
  readonly dose?: PlateNumber;
  /** The weight that ends the shot, or the water; after the shot what has come of it. */
  readonly target?: PlateNumber;
  /** Behind the line at the end: the temperature, after the shot its time. */
  readonly beside?: PlateNumber;
  /** Of the dose to the target, once there are both. */
  readonly ratio?: Pick<ValueText, 'shown' | 'spoken'>;
  /** A bar where something will fill it; without a scale an arrow only leads to the target. */
  readonly way: 'bar' | 'arrow';
  /** How much of the bar is full, 0 to 1. */
  readonly share?: number;
  /**
   * The grind size, for the first recipe of all: it stands here then, and all of them ask for
   * their number with a box until each has one.
   */
  readonly grind?: PlateNumber;
}
