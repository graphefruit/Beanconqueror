import { clockText } from '../core/clock-text';

/**
 * What the VoiceOver Magic Tap does on a new brew: it starts the brew and
 * stops it again. A brew that ran is not saved yet, so another tap leaves it
 * as it is and only says how to go on. A time taken over from another brew is
 * reset before the start.
 */
export type MagicTapAction = 'start' | 'resetAndStart' | 'stop' | 'resetFirst';

export interface MagicTapTimer {
  readonly running: boolean;
  /** The timer ran in this form, so its time belongs to this brew. */
  readonly started: boolean;
  readonly seconds: number;
  readonly milliseconds: number;
  /** Values in the brew graph, see flowPoints. */
  readonly flowPoints: number;
}

export function magicTapAction(timer: MagicTapTimer): MagicTapAction {
  if (timer.running) {
    return 'stop';
  }
  if (timer.started || timer.flowPoints > 0) {
    return 'resetFirst';
  }
  return timer.seconds > 0 || timer.milliseconds > 0
    ? 'resetAndStart'
    : 'start';
}

/** The brew time as the timer shows it, e.g. "0:42". */
export function spokenStopTime(seconds: number): string {
  return clockText(seconds);
}
