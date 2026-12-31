import { afterRenderEffect, signal, type Signal } from '@angular/core';

/**
 * Whether the element, first or last in the content of a sheet or a page, is in sight in it; true
 * until that is known. To be called in an injection context.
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
    const root = target.closest('ion-content');
    const watcher = new IntersectionObserver(
      (seen) => {
        // A page that is not shown, as in another tab, says nothing: what is on it would
        // be out of sight for a moment as it comes back.
        if (root?.getClientRects().length !== 0) {
          isSeen.set(seen.at(-1).isIntersecting);
        }
      },
      // Of the content, or all of it would be out of sight while the sheet comes in.
      { root },
    );
    watcher.observe(target);
    onCleanup(() => watcher.disconnect());
  });
  return isSeen.asReadonly();
}
