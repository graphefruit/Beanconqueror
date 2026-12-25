import type { DigitStep } from '../../../../components/ui/digit-roll/digit-roll.component';
import type { PlateNumber, RecipeView } from './recipe-view';

/** Whether somebody still has to enter it, in the box that stands in its place. */
export function isMissing({
  state,
  text,
}: Pick<PlateNumber, 'state' | 'text'>): boolean {
  return state === 'open' && text === '';
}

/** How many digits it has, 0 for none. */
export function digitsOf(
  number: Pick<PlateNumber, 'text'> | undefined,
): number {
  return number?.text.match(/\d/g)?.length ?? 0;
}

/** A box has an edge of its own, so no line sets such a row apart from what stands above it. */
export function hasBox({ grind, dose, target, beside }: RecipeView): boolean {
  return (
    grind !== undefined ||
    [dose, target, beside].some((number) => number && isMissing(number))
  );
}

/** How a number stands on the plate; one that is typed at this moment is not settled. */
export interface StandingNumber extends Pick<
  PlateNumber,
  'label' | 'text' | 'number' | 'fresh' | 'taken'
> {
  readonly isTyped: boolean;
}

/**
 * The step from one number to the next, for its digits to roll, where another place has set it,
 * such as − and + in the sheet of the machine. What was typed stands there already. What another
 * choice brings, what its undo gives back and what the scale hands over are new numbers.
 */
export function stepBetween(
  before: StandingNumber | undefined,
  now: StandingNumber,
): DigitStep | null {
  if (before?.number === undefined || now.number === undefined) {
    return null;
  }
  const isNew = before.fresh || now.fresh || now.taken !== before.taken;
  const isStep =
    now.label === before.label &&
    now.number !== before.number &&
    !before.isTyped &&
    !now.isTyped &&
    !isNew;
  return isStep
    ? {
        from: before.text,
        to: now.text,
        by: now.number > before.number ? 1 : -1,
      }
    : null;
}
