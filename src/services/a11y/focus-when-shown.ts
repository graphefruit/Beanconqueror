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

/** What was tapped last, while it is kept in its place; only that one is. */
let kept: { readonly element: Element } | undefined;

/** Whether `element` is, or is in, what `keepInPlace` keeps in its place right now. */
export function isKeptInPlace(element: Element | null): boolean {
  return kept?.element.contains(element) === true;
}

/**
 * Keeps `element` where it is on the screen while a change that is about to be made brings or
 * takes something above it: what somebody has tapped does not move away under the finger. The
 * page scrolls by what the height above changes. Whoever scrolls meanwhile is not pulled back:
 * the element then keeps the place it was scrolled to.
 */
export function keepInPlace(element: Element | null | undefined): void {
  const content = element?.closest('ion-content');
  if (!element || !content) {
    return;
  }
  let top = element.getBoundingClientRect().top;
  const turn = { element };
  kept = turn;
  const until = performance.now() + SETTLES_MS;
  void content.getScrollElement().then((scroller) => {
    // The browser would hold on to an element of its own choice, which looks like somebody
    // scrolling.
    scroller.style.overflowAnchor = 'none';
    let scrolled = scroller.scrollTop;
    /** Where the element is in the page, which scrolling does not change. */
    let place = top + scrolled;
    const holding = () => element.isConnected && turn === kept;
    const hold = () => {
      if (!holding()) {
        return;
      }
      const now = element.getBoundingClientRect().top;
      // A page that gets shorter scrolls back by itself: that was nobody's wish.
      const expected = Math.min(
        scrolled,
        scroller.scrollHeight - scroller.clientHeight,
      );
      const placeNow = now + scroller.scrollTop;
      if (
        Math.abs(placeNow - place) < 0.5 &&
        Math.abs(scroller.scrollTop - expected) >= 1
      ) {
        top = now;
      } else if (Math.abs(now - top) >= 0.5) {
        scroller.scrollTop += now - top;
      }
      place = placeNow;
      scrolled = scroller.scrollTop;
    };
    // Told of a new height before the page is painted with it.
    const resized = new ResizeObserver(hold);
    for (
      let around = element.parentElement;
      around && around !== content;
      around = around.parentElement
    ) {
      resized.observe(around);
    }
    const follow = () => {
      hold();
      if (holding() && performance.now() < until) {
        requestAnimationFrame(follow);
      } else {
        resized.disconnect();
        if (turn === kept) {
          kept = undefined;
          scroller.style.overflowAnchor = '';
        }
      }
    };
    requestAnimationFrame(follow);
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
