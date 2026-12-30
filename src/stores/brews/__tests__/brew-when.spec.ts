import moment from 'moment';

import { brewWhen } from '../brew-card-rules';

describe('brewWhen for imported data', () => {
  const now = moment('2026-12-06T20:00:00');
  const when = (at: unknown) =>
    brewWhen(at as number, 'DD.MM.YYYY', (key) => key, 'de', now);

  it('gives neither a day nor a time to a brew without one', () => {
    for (const at of [undefined, null, Number.NaN, 'soon', '']) {
      expect(when(at)).withContext(String(at)).toEqual({ date: '', time: '' });
    }
  });

  it('reads a time stored as text', () => {
    const at = moment('2026-12-04T17:05:00').unix();

    expect(when(String(at))).toEqual({ date: '04.12.2026', time: '17:05' });
  });
});
