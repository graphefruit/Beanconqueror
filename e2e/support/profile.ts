import { expect, type Locator, type Page } from '@playwright/test';

import { mainTabName } from './texts';

/**
 * Pages that are rows of a settings group, not of the hub itself: the hub
 * row of the group comes first (the fields of a brew and of a bean).
 */
const IN_GROUP: Readonly<Record<string, string>> = {
  'Brewing Parameters': 'Brewing',
  'Bean parameters': 'Beans',
};

/** The Profile tab's page; the hub and, on a wide tablet, the group beside it. */
const PROFILE_PAGE = 'app-profile';

/** A settings group page on show; the ones left behind stay hidden in the stack. */
const GROUP_PAGE = 'app-settings-group-page:not(.ion-page-hidden)';

/**
 * The Profile tab's page. The tabs left behind stay in the page, and the gears
 * of the Beans and Brews tabs share their names with hub entries.
 */
export function profileHub(page: Page): Locator {
  return page.locator(PROFILE_PAGE);
}

/** The settings group page on show. */
export function settingsGroupPage(page: Page): Locator {
  return page.locator(GROUP_PAGE);
}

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
  await profileHub(page)
    .getByRole('link', { name: startsWith(group ?? entry) })
    .click();
  if (group !== undefined) {
    await settingsGroupPage(page)
      .getByRole('link', { name: startsWith(entry) })
      .click();
  }
}
