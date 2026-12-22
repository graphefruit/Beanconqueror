import { DestroyRef, inject } from '@angular/core';

import { pluralKey } from '../../stores/core/plural-key';
import { appLanguage, appText } from '../i18n/app-language';
import { Announcer, ProgressAnnouncement } from './announcer.service';

/**
 * Says how many suggestions a field shows ("3 suggestions") while the user
 * types, no more often than a screen reader can follow; 0 ends it. Call in
 * an injection context; it ends with it.
 */
export function suggestionCountAnnouncer(): (count: number) => void {
  const announcer = inject(Announcer);
  const language = appLanguage();
  const text = appText();
  let announcement: ProgressAnnouncement | undefined;
  inject(DestroyRef).onDestroy(() => announcement?.end());
  return (count) => {
    if (count === 0) {
      announcement?.end();
      announcement = undefined;
      return;
    }
    const message = text(pluralKey('SUGGESTIONS_COUNT', count, language()), {
      count,
    });
    if (announcement) {
      announcement.update(message);
    } else {
      announcement = announcer.startProgress(message);
    }
  };
}
