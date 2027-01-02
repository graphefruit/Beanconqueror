import type { Locator, Page } from '@playwright/test';

/**
 * The drag handle of the row of a value in the list of the card views. It is
 * hidden from screen readers, which move a value in its sheet instead.
 */
export function cardLevelGrip(page: Page, rowId: string): Locator {
  return page.locator(`#${rowId} ion-reorder`);
}

/** The card above the views of a bean: hidden from screen readers, which read the views. */
export function beanCardPreview(page: Page): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return page.locator('app-bean-card-preview app-bean-card');
}
