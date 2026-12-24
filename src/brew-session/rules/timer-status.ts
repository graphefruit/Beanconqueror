import moment from 'moment';

/** A time as a brew stores it, the milliseconds beside the seconds. */
export interface ClockTime {
  readonly seconds: number;
  readonly milliseconds: number;
}

/** An old brew can lack a part of its times. */
export function inMilliseconds({ seconds, milliseconds }: ClockTime): number {
  return (seconds || 0) * 1000 + (milliseconds || 0);
}

/** What the status of a clock follows from. */
export interface ClockState {
  readonly seconds: number;
  readonly running: boolean;
  readonly started: boolean;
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

export function timerStatus({
  running,
  started,
  seconds,
}: ClockState): TimerStatus {
  return { running, started, hasTime: seconds > 0, hours: seconds >= 3600 };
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

/**
 * When a brew was started, after a tick of its timer. A timer that is rendered
 * anew in the middle of a brew knows only of its own starts, so the earlier
 * one stays until a timer stands at zero again.
 */
export function brewStart(
  before: number | undefined,
  timer: { readonly seconds: number; readonly beganAt: number | undefined },
): number | undefined {
  return timer.seconds === 0 ? timer.beganAt : (before ?? timer.beganAt);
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

/** The time of a timer as it is shown: "0:25", "1:00:05", with milliseconds if the settings say so. */
export function timerText(
  time: ClockTime,
  settings: TimerFormatSettings | undefined,
): string {
  // In UTC no day has an hour more or less. Rounded, as a time chosen in the
  // dialog has its milliseconds as a fraction of the seconds.
  return moment
    .utc(Math.round(inMilliseconds(time)))
    .format(timerDisplayFormat(time.seconds >= 3600, settings));
}

/**
 * The time of a timer as a time of the day of `displayingTime`: a field shows
 * it with a format of moment, and the time dialog takes and gives one.
 */
export function timerDisplayTime(
  displayingTime: string,
  { seconds, milliseconds }: ClockTime,
): string {
  return moment(displayingTime)
    .startOf('day')
    .add(seconds, 'seconds')
    .add(milliseconds, 'milliseconds')
    .toISOString();
}

/** The time that a time of the day stands for, its milliseconds as a fraction of the seconds. */
export function clockTimeOf(displayingTime: string): ClockTime {
  const time = moment(displayingTime);
  return {
    seconds: time.diff(moment(time).startOf('day')) / 1000,
    milliseconds: 0,
  };
}
