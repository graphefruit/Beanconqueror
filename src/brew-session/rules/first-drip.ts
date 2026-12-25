import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import type { ClockTime } from './timer-status';

/**
 * Whether a weight sets the first drip of an espresso: the threshold is
 * reached, and the brew still wants one. Not within the first second: 0 s
 * stands for none, and a scale may still report the cup then, as a start by
 * pressure or temperature does not wait until it is tared. The barista page
 * records no first drip.
 */
export function firstDripReached(input: {
  style: PREPARATION_STYLE_TYPE | undefined;
  weight: number;
  threshold: number;
  /** Whole seconds of the clock of the brew. */
  seconds: number;
  /**
   * Its field is shown, and no time stands in it: one that is set is never
   * overwritten. Asked last, as it runs for every weight that reaches the
   * threshold.
   */
  wanted: () => boolean;
  baristamode: boolean;
}): boolean {
  return (
    input.style === PREPARATION_STYLE_TYPE.ESPRESSO &&
    input.weight >= input.threshold &&
    input.seconds > 0 &&
    !input.baristamode &&
    input.wanted()
  );
}

/**
 * The time a brew keeps for a first drip at `time`. 0 s stands for none, in the
 * stored brew and wherever it is shown, so a tap within the first second counts
 * as one at its end.
 */
export function firstDripTime(time: ClockTime): ClockTime {
  return time.seconds > 0 ? time : { seconds: 1, milliseconds: 0 };
}
