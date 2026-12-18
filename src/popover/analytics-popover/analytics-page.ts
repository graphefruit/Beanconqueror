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

import { analyticsConsent } from './analytics-consent';

export interface AnalyticsPage {
  /** True from the first answer on: both answers are locked while it is saved. */
  readonly saving: Signal<boolean>;
  /** Saves the answer and closes, also when saving failed (it asks again). */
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
      await consent(given, moment().unix());
      void modalController.dismiss({ dismissed: true }, undefined, popoverId);
    },
  };
}
