import { afterRenderEffect, ElementRef, Signal } from '@angular/core';

/**
 * Opens a sheet with a long choice at its chosen value: the row stands in the
 * middle of the content before the sheet is seen; where it is in sight anyway
 * nothing moves. `chosen` gives the value of its `ion-radio`, and reads the
 * signal of values that are loaded later. It scrolls once, so a search in the
 * sheet stays where it is. Call it in an injection context.
 */
export function openAtChosen(
  content: Signal<ElementRef<HTMLIonContentElement> | undefined>,
  chosen: () => unknown,
): void {
  let isDone = false;
  afterRenderEffect((onCleanup) => {
    const value = chosen();
    const scrolled = content()?.nativeElement;
    const row = [
      ...(scrolled?.querySelectorAll<HTMLElement & { value?: unknown }>(
        'ion-radio',
      ) ?? []),
    ].find((radio) => radio.value === value);
    if (isDone || !row || !scrolled) {
      return;
    }
    // Ionic displays the sheet only after it has been rendered.
    const watcher = new ResizeObserver(() => {
      if (scrolled.clientHeight > 0) {
        isDone = true;
        watcher.disconnect();
        void toMiddle(row, scrolled);
      }
    });
    watcher.observe(scrolled);
    onCleanup(() => watcher.disconnect());
  });
}

async function toMiddle(
  row: HTMLElement,
  content: HTMLIonContentElement,
): Promise<void> {
  const scroller = await content.getScrollElement();
  const at = row.getBoundingClientRect();
  const shown = scroller.getBoundingClientRect();
  if (at.bottom > shown.bottom) {
    scroller.scrollTop +=
      (at.top + at.bottom) / 2 - (shown.top + shown.bottom) / 2;
  }
}
