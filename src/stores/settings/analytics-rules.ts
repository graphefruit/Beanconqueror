import moment from 'moment';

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

/** What decides whether the reminder to share analytics is shown. */
export interface AnalyticsReminderState {
  readonly analytics: boolean | undefined;
  /** Unix seconds of the last answer; 0 when it was never asked. */
  readonly lastAskedAt: number | undefined;
  readonly brews: number;
  readonly beans: number;
}

/** From these many brews or beans on, someone who said no is reminded. */
export const REMINDER_BREWS = 100;
export const REMINDER_BEANS = 20;
/**
 * Calendar months between two reminders, counted in local time: from
 * 31 December the next one comes on the last day of February.
 */
export const REMINDER_MONTHS = 2;

/**
 * Whether to remind someone who said no to analytics (never someone who
 * did not answer yet) with many brews or beans, at most once in
 * `REMINDER_MONTHS`. `now` in milliseconds. A missing time of the last
 * answer never reminds, as before.
 */
export function remindsOfAnalytics(
  state: AnalyticsReminderState,
  now: number,
): boolean {
  if (
    state.analytics !== false ||
    (state.brews < REMINDER_BREWS && state.beans < REMINDER_BEANS)
  ) {
    return false;
  }
  const next = moment
    .unix(state.lastAskedAt)
    .add(REMINDER_MONTHS, 'months')
    .valueOf();
  return next <= now;
}

/**
 * The paragraphs of a translated text that separates them with `<br>`, so
 * it shows without HTML; every language keeps its translation.
 */
export function textParagraphs(text: string): string[] {
  return text
    .split(/(?:<br\s*\/?>\s*)+/i)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph !== '');
}
