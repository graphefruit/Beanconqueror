import { afterRenderEffect, computed, Signal, signal } from '@angular/core';

import { appTextScale } from '../../../classes/angular/text-scale';
import { windowSizes } from '../../../classes/angular/window-size';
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

/**
 * Whether the app shows large text (see `largeText`), from its text size
 * alone: right in the first frame, for a block in the size of the page.
 */
export function largeTextOfApp(): Signal<boolean> {
  const textScale = appTextScale();
  const windowSize = windowSizes();
  return computed(() => {
    windowSize();
    return largeText(window.innerWidth, 16 * textScale());
  });
}
