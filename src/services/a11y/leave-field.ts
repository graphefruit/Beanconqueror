/**
 * Leaves the field below `host` that has the focus. A field tells what was typed only once it is
 * left, and WebKit keeps the focus in it when a key is tapped: so a number that is still being
 * typed counts before whatever that key does.
 */
export function leaveField(host: HTMLElement): void {
  const focused = host.ownerDocument.activeElement;
  const isField =
    focused instanceof HTMLInputElement ||
    focused instanceof HTMLTextAreaElement;
  if (isField && host.contains(focused)) {
    focused.blur();
  }
}
