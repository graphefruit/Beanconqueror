import { ITimer } from '../../../interfaces/timer/iTimer';
import {
  NEW_TIMER_STATUS,
  sameTimerStatus,
  timerDisplayFormat,
  timerStatus,
} from '../timer-status';

describe('timer status', () => {
  function timer(_fields: Partial<ITimer>): ITimer {
    return {
      runTimer: false,
      hasStarted: false,
      hasFinished: false,
      seconds: 0,
      milliseconds: 0,
      ..._fields,
    } as ITimer;
  }

  it('is the status of a new timer before the first count', () => {
    expect(timerStatus(timer({}))).toEqual(NEW_TIMER_STATUS);
  });

  it('follows running, started and finished', () => {
    expect(
      timerStatus(
        timer({ runTimer: true, hasStarted: true, hasFinished: true }),
      ),
    ).toEqual({
      running: true,
      started: true,
      finished: true,
      hasTime: false,
      hours: false,
    });
  });

  it('has a time to reset from the first second on', () => {
    expect(timerStatus(timer({ milliseconds: 900 })).hasTime).toBeFalse();
    expect(timerStatus(timer({ seconds: 1 })).hasTime).toBeTrue();
  });

  it('shows hours from one hour on', () => {
    expect(timerStatus(timer({ seconds: 3599 })).hours).toBeFalse();
    expect(timerStatus(timer({ seconds: 3600 })).hours).toBeTrue();
  });

  it('stays the same while only the time inside a status runs on', () => {
    const before = timerStatus(timer({ runTimer: true, seconds: 5 }));
    const after = timerStatus(
      timer({ runTimer: true, seconds: 6, milliseconds: 20 }),
    );

    expect(sameTimerStatus(before, after)).toBeTrue();
  });

  it('changes with each of its parts', () => {
    for (const key of Object.keys(NEW_TIMER_STATUS)) {
      const changed = { ...NEW_TIMER_STATUS, [key]: true };
      expect(sameTimerStatus(NEW_TIMER_STATUS, changed))
        .withContext(key)
        .toBeFalse();
    }
  });
});

describe('timerDisplayFormat', () => {
  const withMilliseconds = (digits: number) => ({
    brew_milliseconds: true,
    brew_milliseconds_leading_digits: digits,
  });

  it('shows minutes and seconds, and hours from one hour on', () => {
    expect(timerDisplayFormat(false, undefined)).toBe('mm:ss');
    expect(timerDisplayFormat(true, undefined)).toBe('H:mm:ss');
    expect(
      timerDisplayFormat(false, {
        brew_milliseconds: false,
        brew_milliseconds_leading_digits: 3,
      }),
    ).toBe('mm:ss');
  });

  it('adds the chosen number of millisecond digits', () => {
    expect(timerDisplayFormat(false, withMilliseconds(3))).toBe('mm:ss.SSS');
    expect(timerDisplayFormat(false, withMilliseconds(2))).toBe('mm:ss.SS');
    expect(timerDisplayFormat(true, withMilliseconds(1))).toBe('H:mm:ss.S');
  });
});
