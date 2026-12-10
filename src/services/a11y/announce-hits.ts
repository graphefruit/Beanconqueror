import { effect, inject, untracked } from '@angular/core';

import { TranslateService } from '@ngx-translate/core';

import { pluralKey } from '../../stores/core/plural-key';
import { Announcer } from './announcer.service';

/** The count of hits is said once typing has paused this long. */
export const HITS_ANNOUNCE_DELAY_MS = 500;

/**
 * Says `text()` politely once `typed()` has stopped changing for a moment:
 * a count after every key would be noise. Says nothing while `text()` is
 * undefined. Call in an injection context.
 */
export function announceHits(
  typed: () => unknown,
  text: () => string | undefined,
): void {
  const announcer = inject(Announcer);
  effect((onCleanup) => {
    typed();
    const timer = setTimeout(() => {
      const said = untracked(text);
      if (said !== undefined) {
        announcer.announce(said);
      }
    }, HITS_ANNOUNCE_DELAY_MS);
    onCleanup(() => clearTimeout(timer));
  });
}

/** "1 result", "4 results", in the plural form of the app language. */
export function hitsText(translate: TranslateService, count: number): string {
  return translate.instant(
    pluralKey('SEARCH_HITS', count, translate.getCurrentLang() ?? 'en'),
    { count },
  ) as string;
}
