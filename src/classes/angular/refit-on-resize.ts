import { afterRenderEffect, ElementRef, Signal } from '@angular/core';

/**
 * Calls `fit` again whenever the width of `element` changes, as when a
 * dialog that still opens gives its content its width; one that is not there
 * has none. Call in an injection context; the observer ends with the component.
 */
export function refitOnResize(
  element: Signal<ElementRef<HTMLElement> | undefined>,
  fit: () => void,
): void {
  // Read before the writes of this render, so that many elements read
  // their widths in one layout.
  afterRenderEffect({
    earlyRead: (onCleanup) => {
      const target = element()?.nativeElement;
      if (!target) {
        return;
      }
      let width = target.getBoundingClientRect().width;
      const observer = new ResizeObserver(([entry]) => {
        if (entry.contentRect.width !== width) {
          width = entry.contentRect.width;
          fit();
        }
      });
      observer.observe(target);
      onCleanup(() => observer.disconnect());
    },
  });
}
