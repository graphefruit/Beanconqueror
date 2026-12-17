import { expect, type Locator, type Page } from '@playwright/test';

import { sheetWithHeading } from './brew-list';
import { openTab } from './navigation';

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

/** Opens the page of the views of the brew card the way a user goes: brew list › "View" › "Edit views". */
export async function openCardViews(page: Page): Promise<void> {
  await openTab(page, 'Brews');
  await viewButton(page).click();
  await viewSheet(page)
    .getByRole('button', { name: /^Edit views/ })
    .click();
  await expect(page).toHaveURL(/\/home\/brews\/card-views$/);
}
