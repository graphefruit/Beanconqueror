import {
  numberReader,
  type StepperNotation,
} from '../../../../components/ui/stepper/stepper-rules';
import {
  rangeValueText,
  spokenValueText,
} from '../../../../directive/range-name.directive';
import { typedNumberText } from '../../../../stores/core/number-text';
import { roundedNumber } from '../../../../stores/core/rounded-number';
import { ratingAsStars } from '../../../../stores/settings/rating-as-stars';

/** The scale of the ratings: up to `max`, in steps of `step`. */
export interface RatingScale {
  readonly max: number;
  readonly step: number;
}

/** What a brew stores for a rating that somebody has left out on purpose; 0 says nobody was asked. */
export const NONE_GIVEN = -1;

/** Finer than any step, so that 4.3 / 0.1 counts as 43. */
const DECIMALS = 6;

function isOnStep(rating: number, step: number): boolean {
  return Number.isInteger(roundedNumber(rating / step, DECIMALS));
}

/** Whether stars show the rating as it is; undefined for none. */
export function fitsStars(
  rating: number | undefined,
  { max, step }: RatingScale,
): boolean {
  const isGiven = rating !== undefined && rating > 0;
  return (
    ratingAsStars(max, step) &&
    (!isGiven || (rating <= max && isOnStep(rating, step)))
  );
}

/** For the keys that step it. One above a scale that was lowered since stays as it is. */
export function pointsOf(rating: number | undefined, { max }: RatingScale) {
  const isGiven = rating !== undefined && rating > 0;
  return isGiven
    ? { value: rating, max: Math.max(max, rating), isGiven }
    : { value: 0, max, isGiven };
}

/** Where these keys begin with a brew that has none. */
export function middleOf({ max, step }: RatingScale): number {
  const steps = Math.round(roundedNumber(max / 2 / step, DECIMALS));
  return roundedNumber(Math.max(1, steps) * step, DECIMALS);
}

/** Of stored ratings as of typed ones; the stepper would round one to its steps. */
const RATING_STEP = 0.01;

/** Writes and says a rating as it is, also between two steps. */
export function ratingNotation(
  language: string,
  unit: string,
): StepperNotation {
  return {
    show: (rating) => rangeValueText(rating, RATING_STEP, '', language),
    say: (rating) => spokenValueText(rating, RATING_STEP, unit),
    read: numberReader(language),
  };
}

/** What is told of a rating that somebody has given or taken back, as it is typed. */
export function ratingGiven(rating: number | null, language: string): string {
  return typedNumberText(rating > 0 ? rating : NONE_GIVEN, language);
}
