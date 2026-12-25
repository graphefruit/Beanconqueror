import {
  afterNextRender,
  afterRenderEffect,
  type ElementRef,
  type Signal,
} from '@angular/core';

import { refitOnResize } from '../../../../classes/angular/refit-on-resize';

/**
 * Calls `fit` once texts are drawn, and again with all that can make them find room or lose it:
 * another text (`texts` reads the signals of them), another width of `room`, and a font that comes
 * later, where the form is the first screen of the app. Call it in an injection context.
 */
export function fitTexts(
  room: Signal<ElementRef<HTMLElement>>,
  texts: () => unknown,
  fit: () => void,
): void {
  afterRenderEffect(() => {
    texts();
    fit();
  });
  refitOnResize(room, fit);
  afterNextRender(() => {
    void document.fonts?.ready.then(fit);
  });
}
