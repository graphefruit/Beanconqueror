import type { DestroyRef } from '@angular/core';

/**
 * For what comes many times a second and goes straight into the page, past every signal:
 * however often the function it gives is called, `draw` runs once, with the next frame, and
 * takes the newest of all that has come by then. Nothing is drawn any more once `destroyRef`
 * is destroyed, whoever still calls it.
 */
export function oncePerFrame(
  draw: () => void,
  destroyRef: DestroyRef,
): () => void {
  let frame: number | undefined;
  destroyRef.onDestroy(() => cancelAnimationFrame(frame));
  return () => {
    if (destroyRef.destroyed) {
      return;
    }
    frame ??= requestAnimationFrame(() => {
      frame = undefined;
      draw();
    });
  };
}

/** Leaves the page alone where the same text stands there already. */
export function writeText(place: HTMLElement, text: string): void {
  const written = place.firstChild;
  if (!(written instanceof Text)) {
    place.textContent = text;
  } else if (written.data !== text) {
    written.data = text;
  }
}
