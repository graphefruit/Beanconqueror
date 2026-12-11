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

/**
 * Android's WebView text zoom grows glyphs but not rem, em or container
 * queries, so the app turns it off natively and hands the system value over
 * (percent). As the root font size it scales the layout with the text, like
 * -apple-system-body on iOS.
 */
export function applyAndroidTextZoom(document: Document, zoom: unknown): void {
  if (typeof zoom === 'number' && zoom > 0) {
    document.documentElement.style.fontSize = zoom === 100 ? '' : `${zoom}%`;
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
