import type { Locator, Page } from '@playwright/test';

import { sheetWithHeading } from './brew-list';

/** The button of a list head that opens the sheet "View", named after the view. */
export function viewButton(page: Page): Locator {
  return page
    .getByRole('button', { name: /^View: / })
    .filter({ visible: true });
}

/** The open sheet "View". */
export function viewSheet(page: Page): Locator {
  return sheetWithHeading(page, 'View');
}

/** A view in the open sheet, by its name ("Compact"). */
export function viewChoice(page: Page, name: string): Locator {
  return viewSheet(page).getByRole('radio', { name: new RegExp(`^${name}`) });
}
