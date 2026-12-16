import { computed, inject, Signal } from '@angular/core';

import { appLanguage, appText } from '../../services/i18n/app-language';
import { SettingsStore } from '../../stores/settings/settings.store';
import { StatisticTexts } from './statistic-view';

/**
 * The texts of the statistics in the app's language and date format, anew
 * when either changes. Call in an injection context.
 */
export function injectStatisticTexts(): Signal<StatisticTexts> {
  const settings = inject(SettingsStore).settings;
  const language = appLanguage();
  const translate = appText();
  return computed(() => ({
    language: language(),
    dateFormat: settings().date_format || 'DD.MM.YYYY',
    translate,
  }));
}
