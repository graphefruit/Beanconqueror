import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';

/**
 * Whether a weight sets the first drip of an espresso: the threshold is
 * reached and the brew has no first drip yet, so a time once set is never
 * overwritten. The barista page records no first drip.
 */
export function firstDripReached(input: {
  style: PREPARATION_STYLE_TYPE | undefined;
  weight: number;
  threshold: number;
  firstDripSec: number;
  /** Asked last: it runs for every weight that reaches the threshold. */
  fieldShown: () => boolean;
  baristamode: boolean;
}): boolean {
  return (
    input.style === PREPARATION_STYLE_TYPE.ESPRESSO &&
    input.weight >= input.threshold &&
    input.firstDripSec <= 0 &&
    !input.baristamode &&
    input.fieldShown()
  );
}
