import {
  steppedRangeValue,
  typedRangeValue,
} from '../../../directive/range-name.directive';

export interface StepperBounds {
  min: number;
  max: number;
  step: number;
}

/** How a stepper writes and reads a value that is no plain number, e.g. seconds as "0:06". */
export interface StepperNotation {
  /** The value as it stands in the field. */
  readonly show: (value: number) => string;
  /** The value as a screen reader says it, with its unit: "6 seconds". */
  readonly say: (value: number) => string;
  /** The value that was typed; undefined for a text that is none. */
  readonly read: (text: string) => number | undefined;
}

/** A value kept within the bounds and rounded to the decimals of their step. */
export function keptWithin(value: number, bounds: StepperBounds): number {
  return steppedRangeValue(value, 'lower', 0, bounds) as number;
}

/**
 * The number typed into a stepper, kept within its bounds and rounded to the
 * decimals of its step; `null` for "off" (0 or the word for off) where the
 * stepper can be switched off; undefined if the text is no number. Takes a
 * decimal comma as well as a point and the grouping of `language`.
 */
export function parseStepperValue(
  text: string,
  bounds: StepperBounds,
  language: string,
  offWord?: string,
): number | null | undefined {
  const typed = typedRangeValue(text, language);
  if (
    offWord !== undefined &&
    (text.replace(/\s/g, '').toLowerCase() === offWord.toLowerCase() ||
      typed === 0)
  ) {
    return null;
  }
  if (!Number.isFinite(typed)) {
    return undefined;
  }
  return keptWithin(typed, bounds);
}

/**
 * The value after a step: − on the smallest value switches off where the
 * stepper can, and + from off brings back the stored value.
 */
export function steppedValue(
  value: number,
  off: boolean,
  direction: -1 | 1,
  bounds: StepperBounds,
  canSwitchOff: boolean,
): number | null {
  if (off) {
    return direction > 0 ? value : null;
  }
  if (direction < 0 && canSwitchOff && value <= bounds.min) {
    return null;
  }
  return steppedRangeValue(
    value,
    'lower',
    direction * bounds.step,
    bounds,
  ) as number;
}
