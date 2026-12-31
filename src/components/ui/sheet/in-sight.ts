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
    const watcher = new IntersectionObserver(
      (seen) => {
        const last = seen.at(-1);
        // Without a width it is not shown at all, as on the page of another tab: it says
        // nothing then, or it would be out of sight for a moment as the page comes back.
        if (last.boundingClientRect?.width !== 0) {
          isSeen.set(last.isIntersecting);
        }
      },
      // Of the content, or all of it would be out of sight while the sheet comes in.
      { root: target.closest('ion-content') },
    );
    watcher.observe(target);
    onCleanup(() => watcher.disconnect());
  });
  return isSeen.asReadonly();
}
