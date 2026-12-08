/**
 * The user's text size as a share of 16px: what 1rem measures. Measured rather
 * than read from the root's computed font size, because Android's text size
 * scales the rendered text without changing that value.
 */
export function measureTextScale(document: Document): number {
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:absolute;visibility:hidden;font-size:1rem;width:1em;height:0';
  document.body.appendChild(probe);
  const width = probe.getBoundingClientRect().width;
  probe.remove();
  return width / 16;
}
