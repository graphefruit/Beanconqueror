import { DestroyRef } from '@angular/core';

import { Platform } from '@ionic/angular';

import { OVERLAYS } from '../a11y/page-focus.service';

/** Above every other back handler, so that back closes this view first. */
export const DISMISS_BACK_PRIORITY = 9999;

/**
 * Whether no open overlay lies above the view at `host`. Ionic adds its
 * overlays to the document in the order they open.
 */
export function isTopLayer(host: HTMLElement): boolean {
  const open = host.ownerDocument.querySelectorAll(
    `:is(${OVERLAYS}):not(.overlay-hidden)`,
  );
  const top = open.item(open.length - 1);
  return top === null || top === host.closest(OVERLAYS);
}

/**
 * Closes a full-screen view with Android back while it lives. A sheet or
 * dialog opened above the view takes back first, through Ionic's own handler.
 * Returns the release, which the view calls as it closes, so that a second
 * back during the closing animation does not close it twice.
 */
export function dismissOnHardwareBack(
  platform: Platform,
  destroyRef: DestroyRef,
  host: HTMLElement,
  dismiss: () => void,
): () => void {
  // A Platform double without a back button must not break the view.
  const subscription = platform.backButton?.subscribeWithPriority(
    DISMISS_BACK_PRIORITY,
    (processNextHandler) =>
      isTopLayer(host) ? dismiss() : processNextHandler(),
  );
  const release = () => subscription?.unsubscribe();
  destroyRef.onDestroy(release);
  return release;
}
