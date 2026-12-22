import { Signal, signal, WritableSignal } from '@angular/core';

/**
 * From this text size on, the layouts count as large text: lines stack
 * instead of being cut, and what can give way does.
 */
export const LARGE_TEXT_SCALE = 1.3;

/**
 * Whether `scale` counts as large text. At 130 % the measured rem is a hair
 * below 1.3 (1.2998), so the scale is compared in whole percent.
 */
export function isLargeText(scale: number): boolean {
  return Math.round(scale * 100) / 100 >= LARGE_TEXT_SCALE;
}

/** The user's text size as a share of 16px: what 1rem measures. */
export function measureTextScale(document: Document): number {
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:absolute;visibility:hidden;font-size:1rem;width:1em;height:0';
  document.body.appendChild(probe);
  const width = probe.getBoundingClientRect().width;
  probe.remove();
  return width / 16;
}

/** From this text size on a layout counts as large text, e.g. it stacks. */
export const LARGE_TEXT_SCALE = 1.3;

export function isLargeText(scale: number): boolean {
  return Math.round(scale * 100) / 100 >= LARGE_TEXT_SCALE;
}

let scale: WritableSignal<number> | undefined;

/**
 * The user's text size as a signal, measured once on first use and again
 * whenever the app applies a new system text size.
 */
export function appTextScale(): Signal<number> {
  scale ??= signal(measureTextScale(document));
  return scale.asReadonly();
}

/** Measures the text size anew, after the root font size changed. */
export function refreshTextScale(document: Document): void {
  scale?.set(measureTextScale(document));
}

/**
 * Android's WebView text zoom grows glyphs but not rem, em or container
 * queries, so the app turns it off natively and hands the system value over
 * (percent). As the root font size it scales the layout with the text, like
 * -apple-system-body on iOS.
 */
export function applyAndroidTextZoom(document: Document, zoom: unknown): void {
  if (typeof zoom === 'number' && zoom > 0) {
    document.documentElement.style.fontSize = zoom === 100 ? '' : `${zoom}%`;
    refreshTextScale(document);
  }
}

/**
 * The activity stays when the system text size changes, so the native side
 * sets the new value and fires this event (BCAndroidNativeCallsPlugin).
 */
export const ANDROID_TEXT_ZOOM_EVENT = 'bqandroidtextzoom';

export function followAndroidTextZoom(
  page: EventTarget & { document: Document; bqAndroidTextZoom?: unknown },
): void {
  const apply = () =>
    applyAndroidTextZoom(page.document, page.bqAndroidTextZoom);
  apply();
  page.addEventListener(ANDROID_TEXT_ZOOM_EVENT, apply);
}
