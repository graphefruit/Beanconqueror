import { afterRenderEffect } from '@angular/core';

/**
 * Keeps what was touched last in the content of a sheet in sight when its foot grows, as by a key
 * that what was touched has brought up. To be called in an injection context.
 */
export function keepInSight(
  touched: () => EventTarget | null,
  foot: () => HTMLElement,
): void {
  afterRenderEffect((onCleanup) => {
    const target = foot();
    let height = target.offsetHeight;
    const sizes = new ResizeObserver(() => {
      const hasGrown = target.offsetHeight > height;
      height = target.offsetHeight;
      const last = touched();
      if (hasGrown && last instanceof Element) {
        last.scrollIntoView({ block: 'nearest' });
      }
    });
    sizes.observe(target);
    onCleanup(() => sizes.disconnect());
  });
}
