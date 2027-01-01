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
 * Focuses what `target` finds once Angular has rendered the change that
 * shows it. Looks again for up to `frames` frames while it finds nothing.
 */
export function focusAfterRender(
  injector: Injector,
  target: () => HTMLElement | null | undefined,
  frames = 30,
): void {
  afterNextRender(() => focusFound(target, frames), { injector });
}

/**
 * Scrolls what each of `targets` finds into view once Angular has rendered the
 * change that moves it. Where not all fit, the last one stays in view.
 */
export function revealAfterRender(
  injector: Injector,
  ...targets: (() => Element | null | undefined)[]
): void {
  afterNextRender(
    () => {
      for (const target of targets) {
        target()?.scrollIntoView({ block: 'nearest' });
      }
    },
    { injector },
  );
}

/** As long as Ionic may take to draw what a change has brought. */
const SETTLES_MS = 300;

/**
 * Keeps `element` where it is on the screen while a change that is about to be made brings or
 * takes something above it: what somebody has tapped does not move away under the finger. The
 * page scrolls by what the height above changes.
 */
export function keepInPlace(element: Element | null | undefined): void {
  const content = element?.closest('ion-content');
  if (!element || !content) {
    return;
  }
  const top = element.getBoundingClientRect().top;
  const until = performance.now() + SETTLES_MS;
  void content.getScrollElement().then((scroller) => {
    const hold = () => {
      if (!element.isConnected) {
        return;
      }
      const moved = element.getBoundingClientRect().top - top;
      if (Math.abs(moved) >= 0.5) {
        scroller.scrollTop += moved;
      }
      if (performance.now() < until) {
        requestAnimationFrame(hold);
      }
    };
    requestAnimationFrame(hold);
  });
}

function focusFound(
  target: () => HTMLElement | null | undefined,
  frames: number,
): void {
  const element = target();
  if (element) {
    focusWhenShown(element, frames);
  } else if (frames > 0) {
    requestAnimationFrame(() => focusFound(target, frames - 1));
  }
}
