import { afterRenderEffect, signal, type Signal } from '@angular/core';

/**
 * Whether the element, first or last in the content of a sheet or a page or in a menu that
 * scrolls, is in sight in it; true until that is known. At the end it needs a height
 * (`.bq-sheet-end`). To be called in an injection context.
 */
export function isInSight(
  element: () => HTMLElement | undefined,
): Signal<boolean> {
  const isSeen = signal(true);
  afterRenderEffect((onCleanup) => {
    const target = element();
    if (!target) {
      return;
    }
    const root = target.closest('ion-content, [role="menu"]');
    let isPassedOver = false;
    const watcher = new IntersectionObserver(
      (seen) => {
        // A page that is not shown, as in another tab, says nothing: what is on it would
        // be out of sight for a moment as it comes back.
        isPassedOver = root?.getClientRects().length === 0;
        if (!isPassedOver) {
          isSeen.set(seen.at(-1).isIntersecting);
        }
      },
      // Of the content, or all of it would be out of sight while the sheet comes in.
      { root },
    );
    watcher.observe(target);
    // It tells changes only: what is out of sight as the page comes, as in a sheet that opens
    // further down, has to be looked at again.
    const shown = new ResizeObserver(() => {
      if (isPassedOver) {
        watcher.unobserve(target);
        watcher.observe(target);
      }
    });
    if (root) {
      shown.observe(root);
    }
    onCleanup(() => {
      watcher.disconnect();
      shown.disconnect();
    });
  });
  return isSeen.asReadonly();
}
