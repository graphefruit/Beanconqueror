import { DestroyRef, inject, Signal, signal } from '@angular/core';

/** How long sliders stay locked after the content stopped scrolling. */
export const SCROLL_UNLOCK_AFTER_MS = 1000;

export interface ScrollLock {
  /** Sliders take no touch while it holds. */
  readonly scrolling: Signal<boolean>;
  /** For `ionScrollStart` of the ion-content (`[scrollEvents]="true"`). */
  start(): void;
  /** For `ionScrollEnd`. */
  end(): void;
}

/**
 * Locks the sliders of a page while its content scrolls and shortly after,
 * so a swipe over a slider does not change its value. Call in an injection
 * context.
 */
export function scrollLock(): ScrollLock {
  const scrolling = signal(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  inject(DestroyRef).onDestroy(() => clearTimeout(timer));
  return {
    scrolling: scrolling.asReadonly(),
    start: () => {
      clearTimeout(timer);
      scrolling.set(true);
    },
    end: () => {
      clearTimeout(timer);
      timer = setTimeout(() => scrolling.set(false), SCROLL_UNLOCK_AFTER_MS);
    },
  };
}
