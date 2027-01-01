import { expect, type Locator, type Page } from '@playwright/test';

import { FIRST_BREW_DATA, NEW_INSTALL_SETTINGS } from './first-brew-data';
import { currentMainNavItem } from './navigation';
import { seedDatabase } from './seed';

/**
 * Completes the first-run dialogs of a fresh install without adding data:
 * declines analytics and skips bean/method/grinder setup; a new install shows no "What's new".
 */
export async function completeFirstRun(page: Page): Promise<void> {
  await page.getByRole('button', { name: "Don't activate" }).click();

  await page.getByRole('button', { name: 'Set up' }).click();
  for (const title of ['First bean', 'First preparation', 'First grinder']) {
    await expect(
      page.getByRole('heading', { level: 1, name: title }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Skip' }).click();
  }

  await expect(page.getByRole('dialog')).toHaveCount(0);
}

/**
 * What `completeFirstRun` stores: the same first-run answers, device id and versions as after the
 * first run with a brew, and no entries. device-identity.spec.ts compares it with a first run
 * through the UI, so a change in what the app stores fails there.
 */
export const SKIPPED_FIRST_RUN_DATA = {
  DEVICE: FIRST_BREW_DATA.DEVICE,
  SETTINGS: NEW_INSTALL_SETTINGS,
  VERSION: FIRST_BREW_DATA.VERSION,
};

/** What begins a brew on a Home without one: "Set up" while a bean, method or grinder is missing. */
export function homeStartButton(page: Page): Locator {
  return page.getByRole('button', { name: /^(New brew|Set up)$/ });
}

/**
 * Starts the app with what `completeFirstRun` stores, written into the database before the start,
 * and ends on the Home tab as that does. For tests that do not check the first run itself: through
 * the UI it waits for each of its dialogs, which took up to 30 s in a cold WebKit worker.
 */
export async function startWithSkippedFirstRun(page: Page): Promise<void> {
  await seedDatabase(page, SKIPPED_FIRST_RUN_DATA);
  await page.goto('/');
  await expect(currentMainNavItem(page, 'Home')).toBeVisible();
  await expect(homeStartButton(page)).toBeVisible();
}
