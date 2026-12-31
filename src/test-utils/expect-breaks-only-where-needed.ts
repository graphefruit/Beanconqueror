/**
 * `part` at the end of a text moves to a line of its own where it does not fit
 * beside the text, and breaks only where the line is too narrow for it alone.
 */
export function expectBreaksOnlyWhereNeeded(part: HTMLElement): void {
  const text = part.parentElement;
  const setWidth = (width: number) =>
    text.setAttribute('style', `display: block; flex: none; width: ${width}px`);
  setWidth(1000);
  const { width, height } = part.getBoundingClientRect();

  setWidth(Math.ceil(width) + 1);
  expect(part.getBoundingClientRect().height)
    .withContext('on a line of its own')
    .toBe(height);

  setWidth(Math.floor(width) - 5);
  expect(part.getBoundingClientRect().right)
    .withContext('on a line too narrow for it')
    .toBeLessThanOrEqual(text.getBoundingClientRect().right);
  text.removeAttribute('style');
}
