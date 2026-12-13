import { inject, Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';

import { TranslateService } from '@ngx-translate/core';
import { map } from 'rxjs';

import { SrText } from '../../stores/sanremo/profile-text-rules';

/** The text in the language of the app; a value that is a text is translated first. */
export function srText(translate: TranslateService, text: SrText): string {
  const params: Record<string, string | number> = {};
  for (const [name, value] of Object.entries(text.params ?? {})) {
    params[name] = typeof value === 'object' ? srText(translate, value) : value;
  }
  return translate.instant(text.key, params) as string;
}

/** Parts in one line, "5 Stufen · Fluss · auf P1". */
export function srLine(
  translate: TranslateService,
  parts: readonly SrText[],
  separator = ' · ',
): string {
  return parts.map((part) => srText(translate, part)).join(separator);
}

/** The language of the app, so texts computed from it follow a change. Call in an injection context. */
export function appLanguage(): Signal<string> {
  const translate = inject(TranslateService);
  return toSignal(translate.onLangChange.pipe(map((change) => change.lang)), {
    initialValue: translate.getCurrentLang() ?? 'en',
  });
}
