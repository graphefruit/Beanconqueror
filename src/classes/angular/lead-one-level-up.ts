import { effect, ElementRef, inject } from '@angular/core';

import { Platform } from '@ionic/angular';

import {
  DISMISS_BACK_PRIORITY,
  isTopLayer,
} from '../../services/discardGuard/dismiss-on-hardware-back';

/**
 * While `isDeeper`, Android back leads up one level inside the component,
 * instead of closing the sheet or leaving the page that it is part of. The key
 * goes on to what lies above the component, and past a page of another tab,
 * which stays in the document but is not displayed.
 * Call it in an injection context.
 */
export function leadUpWithHardwareBack(
  isDeeper: () => boolean,
  goUp: () => void,
): void {
  const platform = inject(Platform);
  const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  effect((onCleanup) => {
    if (!isDeeper()) {
      return;
    }
    // A Platform double without a back button must not break the view.
    const back = platform.backButton?.subscribeWithPriority(
      DISMISS_BACK_PRIORITY,
      (processNextHandler) =>
        host.getClientRects().length > 0 && isTopLayer(host)
          ? goUp()
          : processNextHandler(),
    );
    onCleanup(() => back?.unsubscribe());
  });
}

/**
 * The same for a page inside a sheet, with Escape as well: Ionic listens for
 * that key on the document and would close the whole sheet.
 */
export function leadUpInSheet(isDeeper: () => boolean, goUp: () => void): void {
  leadUpWithHardwareBack(isDeeper, goUp);
  const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  effect((onCleanup) => {
    if (!isDeeper()) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && isTopLayer(host)) {
        event.stopPropagation();
        goUp();
      }
    };
    document.addEventListener('keydown', onKey, { capture: true });
    onCleanup(() =>
      document.removeEventListener('keydown', onKey, { capture: true }),
    );
  });
}
