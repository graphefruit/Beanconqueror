import { HttpClient } from '@angular/common/http';
import { inject, Injectable, Provider } from '@angular/core';

import {
  provideTranslateLoader,
  provideTranslateService,
  TranslateLoader,
  TranslationObject,
} from '@ngx-translate/core';
import { map, Observable } from 'rxjs';

/**
 * Lokalise writes a text that is not translated yet as an empty string. ngx-translate shows an
 * empty string as it is and falls back to English only for a missing key, so empty texts are
 * dropped. Lists (e.g. the lines of the release notes) are kept as they are.
 */
export function dropEmptyTranslations(
  translations: TranslationObject,
): TranslationObject {
  const result: TranslationObject = {};
  for (const [key, value] of Object.entries(translations)) {
    if (value === '') {
      continue;
    }
    result[key] =
      value !== null && typeof value === 'object' && !Array.isArray(value)
        ? dropEmptyTranslations(value)
        : value;
  }
  return result;
}

const PLURAL_FORMS = ['_ONE', '_TWO', '_FEW', '_MANY'];

/**
 * A counted text is a group of keys ending in a plural form (`pluralKey`).
 * A language has only the forms its grammar needs, and Lokalise leaves the
 * others empty, so each missing form is filled with the language's own
 * _OTHER text instead of falling back to English.
 */
export function withPluralForms(
  translations: TranslationObject,
): TranslationObject {
  const result: TranslationObject = {};
  for (const [key, value] of Object.entries(translations)) {
    result[key] =
      value !== null && typeof value === 'object' && !Array.isArray(value)
        ? withPluralForms(value)
        : value;
  }
  for (const [key, value] of Object.entries(translations)) {
    if (key.endsWith('_OTHER') && typeof value === 'string') {
      const group = key.slice(0, -'_OTHER'.length);
      for (const form of PLURAL_FORMS) {
        result[group + form] ??= value;
      }
    }
  }
  return result;
}

/** Loads ./assets/i18n/<lang>.json without its empty texts, plural forms filled. */
@Injectable()
export class NonEmptyTranslateLoader implements TranslateLoader {
  private readonly http = inject(HttpClient);

  public getTranslation(lang: string): Observable<TranslationObject> {
    return this.http
      .get<TranslationObject>(`./assets/i18n/${lang}.json`)
      .pipe(map((loaded) => withPluralForms(dropEmptyTranslations(loaded))));
  }
}

/** English until the app sets the language of the settings; English fills every missing text. */
export function provideAppTranslation(): Provider[] {
  return provideTranslateService({
    lang: 'en',
    fallbackLang: 'en',
    loader: provideTranslateLoader(NonEmptyTranslateLoader),
  });
}
