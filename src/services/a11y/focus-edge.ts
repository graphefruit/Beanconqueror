/** What Tab stops at. What is hidden or cannot be used matches too, but takes no focus. */
const TABBABLE =
  ':is(a[href], button, input, select, textarea, [tabindex]):not([tabindex^="-"])';

/**
 * Focuses the first or the last control in `place` that Tab reaches, also one in the shadow root
 * of an Ionic host. Tells whether there is one.
 */
export function focusEdge(
  place: Element | ShadowRoot,
  edge: 'first' | 'last',
): boolean {
  const elements = [...place.querySelectorAll('*')];
  if (edge === 'last') {
    elements.reverse();
  }
  return elements.some((element) => {
    const control = element.matches(TABBABLE)
      ? element
      : element.shadowRoot?.querySelector(TABBABLE);
    (control as HTMLElement | undefined)?.focus();
    // A shadow root hands the focus within it on to its host.
    const { activeElement } = element.getRootNode() as Document | ShadowRoot;
    return element === activeElement;
  });
}
