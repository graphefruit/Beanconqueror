import {
  steppedRangeValue,
  typedRangeValue,
} from '../../../directive/range-name.directive';

export interface StepperBounds {
  min: number;
  max: number;
  step: number;
  /** The smallest difference a value keeps, where it can be typed finer than `step`. */
  finest?: number;
}

/** Steps to, or keeps, a value within the bounds, with the decimals it can have. */
function bounded(value: number, delta: number, bounds: StepperBounds): number {
  return steppedRangeValue(value, 'lower', delta, {
    ...bounds,
    step: bounds.finest ?? bounds.step,
  }) as number;
}

/** How a stepper writes and reads a value that is no plain number, e.g. seconds as "0:06". */
export interface StepperNotation {
  /** The value as it stands in the field. */
  readonly show: (value: number) => string;
  /** The value as a screen reader says it, with its unit: "6 seconds". */
  readonly say: (value: number) => string;
  /** The value that was typed; undefined for a text that is none. */
  readonly read: (text: string) => number | undefined;
  /** It is written as a plain number, for which the number pad has every sign. */
  readonly isNumber?: boolean;
}

/** Reads a number with a decimal comma as well as a point and the grouping of `language`. */
export function numberReader(language: string): StepperNotation['read'] {
  return (text) => typedRangeValue(text, language);
}

/**
 * The value typed into a stepper, as `read` finds it in the text, kept within
 * its bounds and rounded to the decimals it can have; `null` for "off" (0 or
 * the word for off) where the stepper can be switched off; undefined for a text
 * that is no value.
 */
export function parseStepperValue(
  text: string,
  bounds: StepperBounds,
  read: StepperNotation['read'],
  offWord?: string,
): number | null | undefined {
  const typed = read(text);
  if (
    offWord !== undefined &&
    (text.replace(/\s/g, '').toLowerCase() === offWord.toLowerCase() ||
      typed === 0)
  ) {
    return null;
  }
  return Number.isFinite(typed) ? bounded(typed, 0, bounds) : undefined;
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
  return bounded(value, direction * bounds.step, bounds);
}
