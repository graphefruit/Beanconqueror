import { analyticsAnswer } from '../analytics-rules';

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
