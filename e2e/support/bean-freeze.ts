import type { Locator, Page } from '@playwright/test';

/**
 * The sheet "Freeze <name>". Its dialog role sits in the shadow root of
 * ion-modal, so a locator below the dialog would not find the slotted content.
 */
export function freezeSheet(page: Page, name: string): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return page.locator('app-bean-freeze-sheet').filter({
    has: page.getByRole('heading', { level: 1, name: `Freeze ${name}` }),
  });
}

/** The sheet "Thaw <name>", found by its heading as the freeze sheet is. */
export function thawSheet(page: Page, name: string): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return page.locator('app-bean-thaw-sheet').filter({
    has: page.getByRole('heading', { level: 1, name: `Thaw ${name}` }),
  });
}
