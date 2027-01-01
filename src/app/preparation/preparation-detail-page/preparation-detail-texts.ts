import { inject } from '@angular/core';

import moment from 'moment';

import { CardRating } from '../../../components/ui/card-marks/card-marks.component';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { AppClock } from '../../../stores/core/app-clock';
import { languageTag, numberText } from '../../../stores/core/number-text';
import { lastUsedText } from '../../../stores/mills/mill-card-rules';
import { ratingDisplay } from '../../../stores/settings/settings-view-rules';
import { SettingsStore } from '../../../stores/settings/settings.store';

/** The numbers, times and ratings of the detail of a method; call it where `inject` works. */
export function preparationDetailTexts() {
  const t = appText();
  const language = appLanguage();
  const today = inject(AppClock).today;
  const settings = inject(SettingsStore).settings;

  const number = (value: number, max: number): string =>
    numberText(value, language(), { max });

  /**
   * "Today 7:10", "Yesterday 7:10" or the date with the time; inside a
   * sentence "last today 7:10".
   */
  const when = (at: number, inSentence = false): string => {
    const day =
      lastUsedText(at, settings().date_format, t, moment(today())) ?? '';
    const word = inSentence
      ? day.toLocaleLowerCase(languageTag(language()))
      : day;
    return `${word} ${moment.unix(at).format('H:mm')}`.trim();
  };

  /**
   * A rating as stars, or as points on a scale that is none of five stars; `said` has
   * the key of the sentence for each.
   */
  const stars = (
    value: number,
    said: { readonly stars: string; readonly points: string },
  ): CardRating => {
    const { brew_rating: max, brew_rating_steps: steps } = settings();
    const shown = ratingDisplay(value, max, steps, language());
    return {
      label: '',
      shown: shown.text,
      spoken: t(shown.stars ? said.stars : said.points, {
        rating: shown.number,
        max,
      }),
      stars:
        shown.stars && !shown.over
          ? { share: value / max, number: shown.number }
          : undefined,
    };
  };

  return { t, language, number, when, stars };
}
