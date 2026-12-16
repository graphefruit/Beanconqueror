import { afterNextRender, Injector } from '@angular/core';

/** What can take focus; an Ionic control takes it with the one in its shadow root. */
const FOCUSABLE = 'button, [tabindex]';

/**
 * Ionic renders a control after Angular and keeps a new card hidden until it
 * has rendered it; a hidden element takes no focus. Tries again for up to
 * `frames` frames.
 */
export function focusWhenShown(
  element: HTMLElement | null | undefined,
  frames = 30,
): void {
  if (!element) {
    return;
  }
  (
    element.shadowRoot?.querySelector<HTMLElement>(FOCUSABLE) ?? element
  ).focus();
  // Focus in the shadow root of a host makes the host the active element.
  if (document.activeElement !== element && frames > 0) {
    requestAnimationFrame(() => focusWhenShown(element, frames - 1));
  }
}

/**
 * Once the next change has rendered, the element of `host` that `selector`
 * finds takes the focus, as soon as it is shown.
 */
export function focusAfterRender(
  host: HTMLElement,
  selector: string,
  injector: Injector,
): void {
  afterNextRender(
    () => focusWhenShown(host.querySelector<HTMLElement>(selector)),
    { injector },
  );
}
