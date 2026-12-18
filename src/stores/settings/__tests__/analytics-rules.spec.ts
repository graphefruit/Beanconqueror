import moment from 'moment';

import {
  analyticsAnswer,
  AnalyticsReminderState,
  remindsOfAnalytics,
  textParagraphs,
} from '../analytics-rules';

describe('analyticsAnswer', () => {
  it('stores the consent and when it was asked', () => {
    expect(analyticsAnswer(true, 1700000000)).toEqual({
      matomo_analytics: true,
      matomo_analytics_last_question: 1700000000,
    });
    expect(analyticsAnswer(false, 1700000001)).toEqual({
      matomo_analytics: false,
      matomo_analytics_last_question: 1700000001,
    });
  });

  it('keeps the time of the last question when none is given', () => {
    expect(analyticsAnswer(false)).toEqual({ matomo_analytics: false });
    expect('matomo_analytics_last_question' in analyticsAnswer(true)).toBe(
      false,
    );
  });
});

describe('remindsOfAnalytics', () => {
  /** Local noon, so no change of summer time moves a day. */
  const NOW = moment('2026-12-18T12:00:00');
  const ago = (amount: number, unit: 'days' | 'months') =>
    NOW.clone().subtract(amount, unit).unix();
  const base: AnalyticsReminderState = {
    analytics: false,
    lastAskedAt: 0,
    brews: 100,
    beans: 0,
  };

  const cases: [string, Partial<AnalyticsReminderState>, boolean][] = [
    ['never asked, 100 brews', {}, true],
    ['never asked, 20 beans', { brews: 0, beans: 20 }, true],
    ['99 brews and 19 beans', { brews: 99, beans: 19 }, false],
    ['analytics on', { analytics: true }, false],
    ['not answered yet', { analytics: undefined }, false],
    ['asked 30 days ago', { lastAskedAt: ago(30, 'days') }, false],
    ['asked 59 days ago', { lastAskedAt: ago(59, 'days') }, false],
    [
      'asked a second before two months',
      { lastAskedAt: ago(2, 'months') + 1 },
      false,
    ],
    ['asked two months ago', { lastAskedAt: ago(2, 'months') }, true],
    ['asked a year ago', { lastAskedAt: ago(12, 'months') }, true],
    ['asked in the future', { lastAskedAt: NOW.unix() + 60 }, false],
    ['no time of the last answer', { lastAskedAt: undefined }, false],
  ];
  for (const [name, state, reminds] of cases) {
    it(`${reminds ? 'reminds' : 'does not remind'}: ${name}`, () => {
      expect(remindsOfAnalytics({ ...base, ...state }, NOW.valueOf())).toBe(
        reminds,
      );
    });
  }

  it('counts calendar months: from 31 December on the last of February', () => {
    const asked = moment('2026-12-31T12:00:00').unix();
    const state = { ...base, lastAskedAt: asked };
    expect(
      remindsOfAnalytics(state, moment('2027-02-27T12:00:00').valueOf()),
    ).toBeFalse();
    expect(
      remindsOfAnalytics(state, moment('2027-02-28T12:00:00').valueOf()),
    ).toBeTrue();
  });
});

describe('textParagraphs', () => {
  it('splits at runs of <br> in any spelling and drops empty parts', () => {
    expect(textParagraphs('One.<br/><br/>Two. <br>Three.<BR />')).toEqual([
      'One.',
      'Two.',
      'Three.',
    ]);
  });

  it('keeps a text without breaks whole', () => {
    expect(textParagraphs('Only one.')).toEqual(['Only one.']);
    expect(textParagraphs('')).toEqual([]);
  });
});
