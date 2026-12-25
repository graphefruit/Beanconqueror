/** Whether something is typed into it. */
export function isField(
  element: EventTarget | null,
): element is HTMLInputElement | HTMLTextAreaElement {
  return (
    element instanceof HTMLInputElement ||
    element instanceof HTMLTextAreaElement
  );
}

/**
 * Leaves the field below `host` that has the focus. A field tells what was typed only once it is
 * left, and WebKit keeps the focus in it when a key is tapped: so a number that is still being
 * typed counts before whatever that key does.
 */
export function leaveField(host: HTMLElement): void {
  const focused = host.ownerDocument.activeElement;
  if (isField(focused) && host.contains(focused)) {
    focused.blur();
  }
}
