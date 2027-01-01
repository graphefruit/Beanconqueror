/**
 * The key in the form that opens the chooser of the bean, the method or the grinder. Its picture
 * can be tapped as well, but it is none for the focus or a screen reader.
 */
export function choiceKey(
  page: HTMLElement,
  of: 'bean' | 'method' | 'mill',
): HTMLElement | null {
  return page.querySelector(`button.${of}:not([tabindex='-1'])`);
}
