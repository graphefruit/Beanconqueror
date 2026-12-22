import { afterRenderEffect, Signal, signal } from '@angular/core';

import { largeText } from '../cell-grid/cell-grid-layout';

/** Above this share of the screen a fixed foot leaves too little for the page. */
const FOOT_SHARE = 0.4;
/** A foot in the flow goes back below this share, so it does not flip at the edge. */
const FOOT_SHARE_BACK = 0.35;

/**
 * Whether the fixed foot of a page goes to the end of its content and
 * scrolls with it: when it would take more than about 40 % of the screen,
 * and with `byText` also from 200 % text size on any screen. Otherwise the
 * page above it could not be read.
 */
export function footFlows(
  screenHeight: number,
  fontSize: number,
  footHeight: number,
  flowing: boolean,
  byText: boolean,
): boolean {
  return (
    (byText && largeText(Number.POSITIVE_INFINITY, fontSize)) ||
    footHeight > screenHeight * (flowing ? FOOT_SHARE_BACK : FOOT_SHARE)
  );
}

/**
 * `footFlows` for the foot `foot()` (a signal, such as a view child),
 * wherever it stands, measured again as the foot, the text size or the
 * window change. Call in an injection context; the page renders the foot at
 * the end of its content while true.
 */
export function footFlowsOf(
  foot: () => HTMLElement | undefined,
  byText: boolean,
): Signal<boolean> {
  const flows = signal(false);
  afterRenderEffect((onCleanup) => {
    const shown = foot();
    // Read here, so the foot is measured again once it has moved.
    const flowing = flows();
    if (!shown) {
      return;
    }
    const measure = (now: boolean) =>
      flows.set(
        footFlows(
          window.innerHeight,
          parseFloat(getComputedStyle(shown).fontSize),
          shown.getBoundingClientRect().height,
          now,
          byText,
        ),
      );
    measure(flowing);
    const again = () => measure(flows());
    const resize = new ResizeObserver(again);
    resize.observe(shown);
    window.addEventListener('resize', again);
    onCleanup(() => {
      resize.disconnect();
      window.removeEventListener('resize', again);
    });
  });
  return flows.asReadonly();
}
