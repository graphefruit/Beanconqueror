import { computed, inject, Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';

import { TranslateService } from '@ngx-translate/core';
import { map } from 'rxjs';

import { SettingsStore } from '../../stores/settings/settings.store';
import { StatisticTexts } from './statistic-view';

/**
 * The texts of the statistics in the app's language and date format, anew
 * when either changes. Call in an injection context.
 */
export function injectStatisticTexts(): Signal<StatisticTexts> {
  const translate = inject(TranslateService);
  const settings = inject(SettingsStore).settings;
  const language = toSignal(
    translate.onLangChange.pipe(map((change) => change.lang)),
    { initialValue: translate.getCurrentLang() ?? 'en' },
  );
  return computed(() => ({
    language: language(),
    dateFormat: settings().date_format || 'DD.MM.YYYY',
    translate: (key: string, params?: Record<string, unknown>) =>
      translate.instant(key, params) as string,
  }));
}
