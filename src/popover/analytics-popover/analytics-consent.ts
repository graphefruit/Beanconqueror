import { inject } from '@angular/core';

import { storedOrReported } from '../../classes/storedOrReported';
import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import {
  AnalyticsAnswer,
  analyticsAnswer,
} from '../../stores/settings/analytics-rules';
import { SettingsCommands } from '../../stores/settings/settings-commands';

/** Saves an answer and resolves whether it was saved; a failure is reported. */
export type AnalyticsWrite = (answer: AnalyticsAnswer) => Promise<boolean>;

/**
 * Saves an answer to the analytics question (`askedAt` in unix seconds, see
 * `analyticsAnswer`) and resolves whether it was saved. A no stops tracking
 * before the write, so nothing is sent while it is saved or when saving
 * fails; a yes starts tracking only once it is saved and no other answer
 * came meanwhile. `write` replaces the plain settings write, e.g. by a
 * section that shows the change at once.
 * Call in an injection context.
 */
export function analyticsConsent(
  write?: AnalyticsWrite,
): (consent: boolean, askedAt?: number) => Promise<boolean> {
  const uiAnalytics = inject(UIAnalytics);
  const uiAlert = inject(UIAlert);
  const commands = inject(SettingsCommands);
  const save: AnalyticsWrite =
    write ??
    ((answer) => storedOrReported(uiAlert, () => commands.change(answer)));
  // A later answer wins: a yes whose write ends after a no given meanwhile
  // must not start tracking.
  let latest = 0;
  return async (consent, askedAt) => {
    const answer = ++latest;
    if (!consent) {
      uiAnalytics.disableTracking();
    }
    const saved = await save(analyticsAnswer(consent, askedAt));
    if (saved && consent && answer === latest) {
      await uiAnalytics.enableTracking();
    }
    return saved;
  };
}
