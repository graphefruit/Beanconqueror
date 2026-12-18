import moment from 'moment';

import '../uiHelper';

describe('moment in Persian', () => {
  // Other specs keep moments made at load time in the global locale.
  let before: string;
  beforeEach(() => (before = moment.locale()));
  afterEach(() => moment.locale(before));

  it('writes dates with Latin digits, as the rest of the app', () => {
    expect(moment.locale('fa')).toBe('fa');
    expect(moment('2026-12-18').format('D MMMM YYYY')).toBe('18 دسامبر 2026');
  });
});
