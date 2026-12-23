import { clockText } from '../core/clock-text';

/**
 * What the VoiceOver Magic Tap does on a new brew: it starts the brew and
 * stops it again. Where the shot is started at the machine, it waits for that
 * and stops waiting, as no brew began that could end. A brew that ran is not
 * saved yet, so another tap leaves it as it is and only says how to go on.
 * What becomes of a time the brew shows before its start is not decided here,
 * but as for "Start" (timeAtStart).
 */
export type MagicTapAction = 'start' | 'stopWaiting' | 'stop' | 'resetFirst';

export interface MagicTapTimer {
  /** The app waits for the machine to report the shot; the timer runs meanwhile. */
  readonly awaitsShot: boolean;
  readonly running: boolean;
  /** The timer ran in this form, so its time belongs to this brew. */
  readonly started: boolean;
  /** Values in the brew graph, see flowPoints. */
  readonly flowPoints: number;
}

export function magicTapAction(timer: MagicTapTimer): MagicTapAction {
  if (timer.awaitsShot) {
    return 'stopWaiting';
  }
  if (timer.running) {
    return 'stop';
  }
  return timer.started || timer.flowPoints > 0 ? 'resetFirst' : 'start';
}

/** The brew time as the timer shows it, e.g. "0:42". */
export function spokenStopTime(seconds: number): string {
  return clockText(seconds);
}
