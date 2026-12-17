import { computed, inject, Injectable, Signal } from '@angular/core';

import { IBeanInformation } from '../../../interfaces/bean/iBeanInformation';
import { Suggest } from '../../../interfaces/suggestion/iSuggestion';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { BeanStore } from '../../../stores/beans/bean.store';
import {
  knownOriginValues,
  originPool,
  originSuggestions,
  ownOriginValues,
} from '../../../stores/beans/origin-suggestion-rules';
import { AppClock } from '../../../stores/core/app-clock';
import { GreenBeanStore } from '../../../stores/green-beans/green-bean.store';

type OriginKey = keyof IBeanInformation;

/** The fields that suggest values; the variety holds a list of them. */
export const SUGGESTED: readonly OriginKey[] = [
  'country',
  'region',
  'variety',
  'processing',
  'harvest_time',
  'farm',
  'farmer',
  'certification',
];

/**
 * The suggestions of the origin fields of one bean page, shared by all its
 * origins: each field's own and known values are prepared once per language
 * and data, not per origin shown.
 */
@Injectable()
export class OriginSuggestions {
  private readonly beans = inject(BeanStore);
  private readonly greenBeans = inject(GreenBeanStore);
  private readonly clock = inject(AppClock);
  private readonly language = appLanguage();
  private readonly text = appText();

  private readonly entries = computed(() => [
    ...this.beans.entries(),
    ...this.greenBeans.entries(),
  ]);
  private readonly year = computed(() =>
    new Date(this.clock.today()).getFullYear(),
  );

  /** One function per field, so a field keeps its suggestions while typing. */
  public readonly suggest: Readonly<Partial<Record<OriginKey, Suggest>>> =
    Object.fromEntries(
      SUGGESTED.map((field) => {
        const pool = this.poolOf(field);
        const suggest: Suggest = (text, limit) =>
          originSuggestions(pool(), text, limit, field === 'variety');
        return [field, suggest];
      }),
    );

  private poolOf(field: OriginKey): Signal<ReturnType<typeof originPool>> {
    return computed(() =>
      originPool(
        ownOriginValues(this.entries(), field),
        knownOriginValues(field, {
          language: this.language(),
          year: this.year(),
          text: (key) => this.text(key),
        }),
      ),
    );
  }
}
