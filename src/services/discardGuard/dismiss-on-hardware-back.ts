import { DestroyRef } from '@angular/core';

import { Platform } from '@ionic/angular';

/** Above every other back handler, so that back closes this view first. */
const DISMISS_BACK_PRIORITY = 9999;

/**
 * Closes a full-screen view with Android back while it lives. Returns the
 * release, which the view calls as it closes, so that a second back during
 * the closing animation does not close it twice.
 */
export function dismissOnHardwareBack(
  platform: Platform,
  destroyRef: DestroyRef,
  dismiss: () => void,
): () => void {
  // A Platform double without a back button must not break the view.
  const subscription = platform.backButton?.subscribeWithPriority(
    DISMISS_BACK_PRIORITY,
    dismiss,
  );
  const release = () => subscription?.unsubscribe();
  destroyRef.onDestroy(release);
  return release;
}
