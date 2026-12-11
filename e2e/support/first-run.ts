import { expect, type Page } from '@playwright/test';

import { FIRST_BREW_DATA, NEW_INSTALL_SETTINGS } from './first-brew-data';
import { currentMainNavItem } from './navigation';
import { seedDatabase } from './seed';

/**
 * Completes the first-run dialogs of a fresh install without adding data:
 * declines analytics, skips bean/method/grinder setup and dismisses "What's new".
 */
export async function completeFirstRun(page: Page): Promise<void> {
  await page.getByRole('button', { name: "Don't activate" }).click();

  // Only the step being shown is in the accessibility tree; its name says which.
  for (const step of ['Step 2 of 5', 'Step 3 of 5', 'Step 4 of 5']) {
    await page
      .getByRole('group', { name: step })
      .getByRole('button', { name: 'Skip' })
      .click();
  }

  await page
    .getByRole('group', { name: 'Step 5 of 5' })
    .getByRole('button', { name: 'Next' })
    .click();

  await page.getByRole('button', { name: 'Understood' }).click();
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

/**
 * Starts the app with what `completeFirstRun` stores, written into the database before the start,
 * and ends on the Home tab as that does. For tests that do not check the first run itself: through
 * the UI it waits for each of its dialogs, which took up to 30 s in a cold WebKit worker.
 */
export async function startWithSkippedFirstRun(page: Page): Promise<void> {
  await seedDatabase(page, SKIPPED_FIRST_RUN_DATA);
  await page.goto('/');
  await expect(currentMainNavItem(page, 'Home')).toBeVisible();
  await expect(page.getByRole('button', { name: 'New brew' })).toBeVisible();
}
