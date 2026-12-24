/** Finds what a driver needs in the page; without it the test says in words what is missing. */
export function findElement(
  page: HTMLElement,
  selector: string,
  what: string,
): HTMLElement {
  const found = page.querySelector<HTMLElement>(selector);
  if (!found) {
    throw new Error(`There is no ${what}`);
  }
  return found;
}
