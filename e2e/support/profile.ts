import { expect, type Page } from '@playwright/test';

import { mainTabName } from './texts';

/**
 * Pages that are rows of a settings group, not of the hub itself: the hub
 * row of the group comes first (the fields of a brew and of a bean).
 */
const IN_GROUP: Readonly<Record<string, string>> = {
  'Brewing Parameters': 'Brewing',
  'Bean parameters': 'Beans',
};

function startsWith(text: string): RegExp {
  return new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
}

/**
 * Shows the Profile hub: the tab shows the page it was left on; tapping it
 * again goes back to the hub.
 */
export async function showProfileHub(page: Page): Promise<void> {
  const tab = page.getByRole('tab', { name: mainTabName('Profile') });
  await expect(async () => {
    await tab.click();
    await expect(page).toHaveURL(/\/home\/profile$/, { timeout: 2000 });
  }).toPass();
}

/**
 * Opens a page the way users reach every section that is not a tab of its
 * own: the Profile tab, then the hub entry whose name starts with `entry`
 * (the entry's state or description follows in its accessible name). The
 * fields of a brew or a bean open from their settings group.
 */
export async function openFromProfile(
  page: Page,
  entry: string,
): Promise<void> {
  await showProfileHub(page);
  const group = IN_GROUP[entry];
  // The tabs left behind stay in the page, and the gears of the Beans and
  // Brews tabs share their names with hub entries.
  await page
    .locator('app-profile')
    .getByRole('link', { name: startsWith(group ?? entry) })
    .click();
  if (group !== undefined) {
    await page
      .locator('app-settings-group-page:not(.ion-page-hidden)')
      .getByRole('link', { name: startsWith(entry) })
      .click();
  }
}
