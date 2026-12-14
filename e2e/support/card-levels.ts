import type { Locator, Page } from '@playwright/test';

/**
 * The drag handle of the row of a value in the list of the card views. It is
 * hidden from screen readers, which move a value in its sheet instead.
 */
export function cardLevelGrip(page: Page, rowId: string): Locator {
  return page.locator(`#${rowId} ion-reorder`);
}
