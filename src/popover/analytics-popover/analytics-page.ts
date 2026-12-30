import {
  DestroyRef,
  DOCUMENT,
  ElementRef,
  inject,
  signal,
  Signal,
} from '@angular/core';

import { ModalController, Platform } from '@ionic/angular';

import moment from 'moment';

import { Announcer } from '../../services/a11y/announcer.service';
import { appText } from '../../services/i18n/app-language';
import { analyticsConsent } from './analytics-consent';

export interface AnalyticsPage {
  /** True from the first answer on: both answers are locked while it is saved. */
  readonly saving: Signal<boolean>;
  /**
   * Saves the answer, says it and closes, also when saving failed (it asks
   * again).
   */
  answer(consent: boolean): Promise<void>;
}

/**
 * What the pages that ask about analytics share: hardware back does not
 * skip the question, the title takes the focus once the page is shown, and
 * one answer is saved with when it was given. Call in an injection context
 * of the page.
 */
export function analyticsPage(popoverId: string): AnalyticsPage {
  const modalController = inject(ModalController);
  const document = inject(DOCUMENT);
  const destroyRef = inject(DestroyRef);
  const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  const consent = analyticsConsent();
  const announcer = inject(Announcer);
  const text = appText();
  const saving = signal(false);

  const hardwareBack = inject(Platform).backButton.subscribeWithPriority(
    9999,
    () => undefined,
  );
  // The screen reader starts at the title, not at the first button.
  const focusTitle = (event: Event) => {
    if (event.target === host.closest('ion-modal')) {
      host.querySelector<HTMLElement>('h1')?.focus();
    }
  };
  document.addEventListener('ionModalDidPresent', focusTitle, true);
  destroyRef.onDestroy(() => {
    hardwareBack.unsubscribe();
    document.removeEventListener('ionModalDidPresent', focusTitle, true);
  });

  return {
    saving,
    answer: async (given) => {
      if (saving()) {
        return;
      }
      saving.set(true);
      // The page closes, so the choice is said instead of shown.
      if (await consent(given, moment().unix())) {
        announcer.announce(text(given ? 'ANALYTICS.ON' : 'ANALYTICS.OFF'));
      }
      void modalController.dismiss({ dismissed: true }, undefined, popoverId);
    },
  };
}
