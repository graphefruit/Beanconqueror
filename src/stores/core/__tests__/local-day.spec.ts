import { localDay, storedSeconds } from '../local-day';

const seconds = (date: Date) => date.getTime() / 1000;

describe('localDay', () => {
  it('puts a time just after midnight into its own day, one just before into the day before', () => {
    expect(localDay(seconds(new Date(2026, 11, 14, 0, 0, 30)))).toEqual({
      day: '2026-12-14',
      month: '2026-12',
    });
    expect(localDay(seconds(new Date(2026, 11, 13, 23, 59, 30))).day).toBe(
      '2026-12-13',
    );
    expect(localDay(seconds(new Date(2026, 0, 1, 0, 0))).month).toBe('2026-01');
  });

  it('keeps the day on the nights the clock changes', () => {
    // In zones with summer time these nights are 23 and 25 hours long.
    for (const [month, day] of [
      [2, 29],
      [9, 25],
    ]) {
      const midnight = new Date(2026, month, day, 0, 0);
      const late = new Date(2026, month, day, 23, 59);
      expect(localDay(seconds(midnight)).day).toBe(
        `2026-${String(month + 1).padStart(2, '0')}-${day}`,
      );
      expect(localDay(seconds(late)).day).toBe(localDay(seconds(midnight)).day);
      const next = new Date(2026, month, day + 1, 0, 0);
      expect(localDay(seconds(next)).day).not.toBe(localDay(seconds(late)).day);
    }
  });
});

describe('storedSeconds', () => {
  it('reads a time stored as a number or as text', () => {
    expect(storedSeconds(1_765_700_000)).toBe(1_765_700_000);
    expect(storedSeconds('1765700000')).toBe(1_765_700_000);
  });

  it('reads a time stored in milliseconds as seconds', () => {
    expect(storedSeconds(1_765_700_000_987)).toBe(1_765_700_000);
    expect(storedSeconds('1765700000987')).toBe(1_765_700_000);
  });

  it('reads no time from what is none', () => {
    for (const value of [undefined, null, '', ' ', 'gestern', NaN, 0, -5, {}]) {
      expect(storedSeconds(value))
        .withContext(JSON.stringify(value) ?? 'undefined')
        .toBeUndefined();
    }
  });
});
