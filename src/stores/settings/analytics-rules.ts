import { ISettings } from '../../interfaces/settings/iSettings';

export type AnalyticsAnswer = Pick<ISettings, 'matomo_analytics'> &
  Partial<Pick<ISettings, 'matomo_analytics_last_question'>>;

/**
 * The settings an answer to the analytics question changes. `askedAt` (unix
 * seconds) is when the question was answered, from which the reminder after
 * a no is counted; the welcome leaves it out and keeps the time stored.
 */
export function analyticsAnswer(
  consent: boolean,
  askedAt?: number,
): AnalyticsAnswer {
  return askedAt === undefined
    ? { matomo_analytics: consent }
    : { matomo_analytics: consent, matomo_analytics_last_question: askedAt };
}
