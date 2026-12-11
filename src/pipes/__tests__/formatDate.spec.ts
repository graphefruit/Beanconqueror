import moment from 'moment';

import { FormatDatePipe } from '../formatDate';

describe('FormatDatePipe', () => {
  const pipe = new FormatDatePipe();
  let locale: string;

  beforeEach(() => {
    locale = moment.locale();
    moment.locale('en');
  });

  afterEach(() => {
    moment.locale(locale);
  });

  // Noon UTC is the same day in Berlin and in UTC.
  const noon = '2026-03-01T12:00:00Z';

  it('formats a date in the format of the settings', () => {
    expect(pipe.transform(noon, ['DD.MM.YYYY'])).toBe('01.03.2026');
  });

  it('reads a number as seconds since 1970', () => {
    const seconds = Date.parse(noon) / 1000;

    expect(pipe.transform(seconds, ['DD.MM.YYYY'])).toBe('01.03.2026');
  });

  it('writes out weekday, date and time without a format', () => {
    expect(pipe.transform(noon, undefined)).toMatch(/^Sun, Mar 1, 2026 \d/);
  });

  it('shows nothing for no date', () => {
    for (const value of [null, undefined, '']) {
      expect(pipe.transform(value, ['DD.MM.YYYY'])).toBe('');
    }
  });
});
