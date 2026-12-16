import { inject, Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';

import { TranslateService } from '@ngx-translate/core';
import { map } from 'rxjs';

/**
 * The language of the app, so texts computed from it follow a change. Call in
 * an injection context. It is the name of the translation file ('zh_TW'), not
 * a tag Intl or toLocale* take: they get it through `languageTag()`.
 */
export function appLanguage(): Signal<string> {
  const translate = inject(TranslateService);
  return toSignal(translate.onLangChange.pipe(map((change) => change.lang)), {
    initialValue: translate.getCurrentLang() ?? 'en',
  });
}

/** A text of the app by its key, translated with its parameters. */
export type AppText = (key: string, params?: object) => string;

/**
 * Translates in the language of the app. The translations are signals, so a
 * computed() text that uses it follows a change. Call in an injection context.
 */
export function appText(): AppText {
  const translate = inject(TranslateService);
  return (key, params) =>
    translate.instant(key, params as Record<string, unknown>) as string;
}
