import { afterRenderEffect, Signal, signal } from '@angular/core';

import { largeText } from './cell-grid-layout';

/**
 * Whether `element()` shows large text (see `largeText`), measured again as
 * its size or the text size changes. Call in an injection context.
 */
export function largeTextOf(element: () => HTMLElement): Signal<boolean> {
  const large = signal(false);
  afterRenderEffect((onCleanup) => {
    const shown = element();
    const measure = () =>
      large.set(
        largeText(
          window.innerWidth,
          parseFloat(getComputedStyle(shown).fontSize),
        ),
      );
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(shown);
    onCleanup(() => resize.disconnect());
  });
  return large.asReadonly();
}
