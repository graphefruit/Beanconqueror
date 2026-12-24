/**
 * A tap on a field as WebKit does it: the press brings the focus, and the caret
 * is set as it is let go, unless that is prevented.
 */
export function tapField(field: HTMLInputElement, caret: number): void {
  const mouse = (type: string) =>
    field.dispatchEvent(
      new MouseEvent(type, { bubbles: true, cancelable: true }),
    );
  mouse('mousedown');
  field.focus();
  if (mouse('mouseup')) {
    field.setSelectionRange(caret, caret);
  }
  mouse('click');
}

/** Types in place of what is selected in the field that has the focus. */
export function typeKeys(text: string): void {
  document.execCommand('insertText', false, text);
}
