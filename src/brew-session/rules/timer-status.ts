import { ITimer } from '../../interfaces/timer/iTimer';

/** A time as a brew stores it, the milliseconds beside the seconds. */
export interface ClockTime {
  readonly seconds: number;
  readonly milliseconds: number;
}

/** What the buttons and the time format of a timer depend on. */
export interface TimerStatus {
  readonly running: boolean;
  readonly started: boolean;
  /** There is a time to reset. */
  readonly hasTime: boolean;
  /** From one hour on the time shows its hours. */
  readonly hours: boolean;
}

export const NEW_TIMER_STATUS: TimerStatus = {
  running: false,
  started: false,
  hasTime: false,
  hours: false,
};

export function timerStatus(timer: ITimer): TimerStatus {
  return {
    running: timer.runTimer,
    started: timer.hasStarted,
    hasTime: timer.seconds > 0,
    hours: timer.seconds >= 3600,
  };
}

/**
 * A running timer counts every few milliseconds; its status changes far less
 * often, and only a change of the status renders the timer again.
 */
export function sameTimerStatus(a: TimerStatus, b: TimerStatus): boolean {
  return (
    a.running === b.running &&
    a.started === b.started &&
    a.hasTime === b.hasTime &&
    a.hours === b.hours
  );
}

export interface TimerFormatSettings {
  readonly brew_milliseconds: boolean;
  readonly brew_milliseconds_leading_digits: number;
}

/** The moment format of the time a timer shows: "0:25", "10:25", "1:00:05". */
export function timerDisplayFormat(
  hours: boolean,
  settings: TimerFormatSettings | undefined,
): string {
  let fraction = '';
  if (settings?.brew_milliseconds) {
    if (settings.brew_milliseconds_leading_digits === 3) {
      fraction = '.SSS';
    } else if (settings.brew_milliseconds_leading_digits === 2) {
      fraction = '.SS';
    } else {
      fraction = '.S';
    }
  }
  return (hours ? 'H:mm:ss' : 'm:ss') + fraction;
}
