import moment from 'moment';

import {
  brewStart,
  ClockState,
  clockTimeOf,
  NEW_TIMER_STATUS,
  sameTimerStatus,
  timerDisplayFormat,
  timerDisplayTime,
  timerStatus,
  timerText,
} from '../timer-status';

describe('timer status', () => {
  function timer(_fields: Partial<ClockState>): ClockState {
    return { running: false, started: false, seconds: 0, ..._fields };
  }

  it('is the status of a new timer before the first count', () => {
    expect(timerStatus(timer({}))).toEqual(NEW_TIMER_STATUS);
  });

  it('follows running and started', () => {
    expect(timerStatus(timer({ running: true, started: true }))).toEqual({
      running: true,
      started: true,
      hasTime: false,
      hours: false,
    });
  });

  it('has a time to reset from the first second on', () => {
    expect(timerStatus(timer({ seconds: 0 })).hasTime).toBeFalse();
    expect(timerStatus(timer({ seconds: 1 })).hasTime).toBeTrue();
  });

  it('shows hours from one hour on', () => {
    expect(timerStatus(timer({ seconds: 3599 })).hours).toBeFalse();
    expect(timerStatus(timer({ seconds: 3600 })).hours).toBeTrue();
  });

  it('stays the same while only the time inside a status runs on', () => {
    const before = timerStatus(timer({ running: true, seconds: 5 }));
    const after = timerStatus(timer({ running: true, seconds: 6 }));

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

  const shown = (seconds: number, milliseconds = 0) => {
    const time = moment()
      .startOf('day')
      .add(seconds, 'seconds')
      .add(milliseconds, 'milliseconds');
    return (format: string) => time.format(format);
  };

  it('shows the minutes without a leading zero', () => {
    const format = (seconds: number) =>
      shown(seconds)(timerDisplayFormat(seconds >= 3600, undefined));
    expect(format(0)).toBe('0:00');
    expect(format(25)).toBe('0:25');
    expect(format(625)).toBe('10:25');
    expect(format(3599)).toBe('59:59');
    expect(format(3605)).toBe('1:00:05');
    expect(format(36000 + 125)).toBe('10:02:05');
    expect(shown(25, 340)(timerDisplayFormat(false, withMilliseconds(2)))).toBe(
      '0:25.34',
    );
  });

  it('shows minutes and seconds, and hours from one hour on', () => {
    expect(timerDisplayFormat(false, undefined)).toBe('m:ss');
    expect(timerDisplayFormat(true, undefined)).toBe('H:mm:ss');
    expect(
      timerDisplayFormat(false, {
        brew_milliseconds: false,
        brew_milliseconds_leading_digits: 3,
      }),
    ).toBe('m:ss');
  });

  it('adds the chosen number of millisecond digits', () => {
    expect(timerDisplayFormat(false, withMilliseconds(3))).toBe('m:ss.SSS');
    expect(timerDisplayFormat(false, withMilliseconds(2))).toBe('m:ss.SS');
    expect(timerDisplayFormat(true, withMilliseconds(1))).toBe('H:mm:ss.S');
  });
});

describe('timerText', () => {
  const text = (seconds: number, milliseconds = 0, digits?: number) =>
    timerText(
      { seconds, milliseconds },
      {
        brew_milliseconds: digits !== undefined,
        brew_milliseconds_leading_digits: digits ?? 3,
      },
    );

  it('is the time in minutes and seconds, and in hours from one hour on', () => {
    expect(text(7)).toBe('0:07');
    expect(text(3599)).toBe('59:59');
    expect(text(3605)).toBe('1:00:05');
  });

  it('has the milliseconds only where the settings show them, with their digits', () => {
    expect(text(65, 48)).toBe('1:05');
    expect(text(65, 48, 3)).toBe('1:05.048');
    expect(text(65, 480, 1)).toBe('1:05.4');
  });

  it('keeps the milliseconds of a time chosen in the dialog', () => {
    expect(text(8.29, 0, 3)).toBe('0:08.290');
  });

  it('is zero for a time an old brew lacks', () => {
    expect(text(undefined, undefined)).toBe('0:00');
    expect(text(null, null, 3)).toBe('0:00.000');
  });
});

describe('the start of a brew', () => {
  it('is the one of its timer, also when that goes on from a time it was given', () => {
    expect(brewStart(undefined, { seconds: 0, beganAt: 100 })).toBe(100);
    expect(brewStart(undefined, { seconds: 30, beganAt: 100 })).toBe(100);
  });

  it('stays while the timer counts, and when it is rendered anew and goes on', () => {
    expect(brewStart(100, { seconds: 30, beganAt: 100 })).toBe(100);
    expect(brewStart(100, { seconds: 30, beganAt: undefined })).toBe(100);
    expect(brewStart(100, { seconds: 31, beganAt: 500 })).toBe(100);
  });

  it('is gone once the timer is reset, and new when a machine starts it over', () => {
    expect(brewStart(100, { seconds: 0, beganAt: undefined })).toBeUndefined();
    expect(brewStart(100, { seconds: 0, beganAt: 500 })).toBe(500);
  });
});

describe('the time of a timer as a time of the day', () => {
  const day = moment('2026-12-22T17:05:09').toISOString();

  it('is that long after midnight of the day it had', () => {
    const shown = moment(
      timerDisplayTime(day, { seconds: 3725, milliseconds: 40 }),
    );

    expect(shown.format('YYYY-MM-DD HH:mm:ss.SSS')).toBe(
      '2026-12-22 01:02:05.040',
    );
  });

  it('is midnight for a time an old brew lacks', () => {
    for (const missing of [undefined, null]) {
      const shown = timerDisplayTime(day, {
        seconds: missing,
        milliseconds: missing,
      });
      expect(moment(shown).format('HH:mm:ss.SSS')).toBe('00:00:00.000');
    }
  });

  it('gives its time back', () => {
    const time = { seconds: 3725, milliseconds: 0 };

    expect(clockTimeOf(timerDisplayTime(day, time))).toEqual(time);
  });
});
