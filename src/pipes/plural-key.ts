import { inject, Pipe, PipeTransform } from '@angular/core';

import { TranslateService } from '@ngx-translate/core';

import { pluralKey } from '../stores/core/plural-key';

/**
 * The key of a counted text in the plural form of the app language:
 * `{{ 'BEAN_AGE.DAYS' | pluralKey: days | translate: { count: days } }}`.
 * Impure like the translate pipe, so it follows a change of the language.
 */
@Pipe({ name: 'pluralKey', pure: false })
export class PluralKeyPipe implements PipeTransform {
  private readonly translate = inject(TranslateService);

  public transform(prefix: string, count: number): string {
    return pluralKey(prefix, count, this.translate.getCurrentLang() ?? 'en');
  }
}
