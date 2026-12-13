import { inject, Pipe, PipeTransform } from '@angular/core';

import { TranslateService } from '@ngx-translate/core';

import { numberText } from '../stores/core/number-text';

/**
 * A value rounded to `format` decimals (2 by default) with the decimal sign of
 * the app language; 0 for no number. Impure like the translate pipe, so it
 * follows a change of the language.
 */
@Pipe({ name: 'toFixed', pure: false })
export class ToFixedPipe implements PipeTransform {
  private readonly translate = inject(TranslateService);

  public transform(value: unknown, format?: number | string): string {
    const parsed = parseFloat(value as string);
    const decimals = format === undefined || format === '' ? 2 : +format;
    return numberText(
      Number.isFinite(parsed) ? parsed : 0,
      this.translate.getCurrentLang() ?? 'en',
      { max: decimals, grouping: false },
    );
  }
}
