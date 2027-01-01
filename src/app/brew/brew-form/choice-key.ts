/**
 * The row in the form that opens the chooser of the bean, the method or the grinder; `at` says
 * which of several beans.
 */
export function choiceKey(
  page: HTMLElement,
  of: 'bean' | 'method' | 'mill',
  at = 0,
): HTMLElement | null {
  const rows = page.querySelectorAll<HTMLElement>(
    `app-brew-choice button.${of}`,
  );
  return rows[at] ?? rows[0] ?? null;
}

/** The first weight of a bean, or the row of that where the brew has no field for one. */
export function weightKey(page: HTMLElement, at: number): HTMLElement | null {
  const row = choiceKey(page, 'bean', at);
  return (
    row
      ?.closest('.bean-row')
      ?.querySelector<HTMLElement>('input:not([readonly])') ?? row
  );
}
