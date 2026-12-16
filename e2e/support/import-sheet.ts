import type { Locator, Page } from '@playwright/test';

/**
 * The content of the import sheet. Its dialog role sits in the shadow root of
 * ion-modal, so a locator below the dialog would not find the slotted content.
 */
const IMPORT_SHEET = 'app-import-sheet';

/** The import sheet, while it asks, runs or reports. */
export function importSheet(page: Page): Locator {
  return page.locator(IMPORT_SHEET);
}
