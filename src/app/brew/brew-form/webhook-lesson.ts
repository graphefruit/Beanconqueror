import { inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { UILog } from '../../../services/uiLog';
import { SettingsCommands } from '../../../stores/settings/settings-commands';
import { BREW_SESSION } from './brew-form-session';

/**
 * Stores what a shot has taught of the lag of the webhook: how long the coffee flows on once it
 * was called. The next shot goes by it. Call in the injection context of the page.
 */
export function injectWebhookLesson(): void {
  const settings = inject(SettingsCommands);
  const log = inject(UILog);
  inject(BREW_SESSION)
    .events$.pipe(takeUntilDestroyed())
    .subscribe((event) => {
      const lesson = event.kind === 'stopped' ? event.shot.lesson : undefined;
      if (lesson?.of === 'webhook' && lesson.lag !== lesson.used) {
        log.log(
          `[Webhook BBW] Auto-adjusting lag from ${lesson.used}s to ${lesson.lag}s`,
        );
        void settings.change({
          brew_by_weight_webhook: { learnedLagTime: lesson.lag },
        });
      }
    });
}
