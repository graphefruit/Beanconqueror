/**
 * Shows all of a line, then does without one thing after the other as long as it is cut
 * off. Each of `steps` is a class that hides or shortens something and stays with the
 * next. Straight on the elements: measuring needs the line drawn each way, which a render
 * per step would only delay.
 */
export function fitLine(
  line: HTMLElement,
  text: HTMLElement,
  steps: readonly string[],
): void {
  line.classList.remove(...steps);
  for (const step of steps) {
    if (!isCut(line) && !isCut(text)) {
      return;
    }
    line.classList.add(step);
  }
}

function isCut({ scrollWidth, clientWidth }: HTMLElement): boolean {
  return scrollWidth > clientWidth + 1;
}
