import { computed, inject, Signal } from '@angular/core';

import moment from 'moment';

import { appLanguage, appText } from '../../../services/i18n/app-language';
import {
  BeanUsageStore,
  NO_USAGE,
} from '../../../stores/beans/bean-usage.store';
import { AppClock } from '../../../stores/core/app-clock';
import { dateFormatsOf, dayText } from '../../../stores/core/value-text';
import { PackTextContext } from '../bean-card/pack-card-texts';

/** What the rows of bags are written with. Call in an injection context. */
export function injectPackTexts(): Signal<PackTextContext> {
  const { usage } = inject(BeanUsageStore);
  const { today } = inject(AppClock);
  const t = appText();
  const language = appLanguage();
  return computed(() => {
    const counted = usage();
    const formats = dateFormatsOf(t);
    const now = moment(today());
    return {
      t,
      language: language(),
      today: today(),
      day: (at) => dayText(at, formats, now),
      usageOf: (uuid) => counted.get(uuid) ?? NO_USAGE,
    };
  });
}
