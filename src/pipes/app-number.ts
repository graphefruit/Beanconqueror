import { inject, Pipe, PipeTransform } from '@angular/core';

import { TranslateService } from '@ngx-translate/core';

import { numberText } from '../stores/core/number-text';

/**
 * A number in the language of the app, with at most `max` and at least `min`
 * decimals: `{{ 1.5 | appNumber: 1 }}` shows "1,5" in German. Impure like the
 * translate pipe, so it follows a change of the language.
 */
@Pipe({ name: 'appNumber', pure: false })
export class AppNumberPipe implements PipeTransform {
  private readonly translate = inject(TranslateService);

  public transform(value: number | null | undefined, max = 0, min = 0): string {
    if (value === null || value === undefined || !Number.isFinite(value)) {
      return '';
    }
    const language = this.translate.getCurrentLang() ?? 'en';
    return numberText(value, language, { max, min });
  }
}
