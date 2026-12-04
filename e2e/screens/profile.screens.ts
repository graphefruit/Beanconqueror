import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { startWithSkippedFirstRun } from '../support/first-run';
import { settingSwitch } from '../support/settings';

/** The screens of the profile hub, for `pnpm e2e:screens` (see playwright.screens.config.ts). */

const shot = (page: Page, name: string) =>
  expect(page).toHaveScreenshot(`${name}.png`);

async function backToProfile(page: Page): Promise<void> {
  await page.goBack();
  await expect(page).toHaveURL(/\/home\/profile$/);
}

test('profile hub and section switches', async ({ page }) => {
  await startWithSkippedFirstRun(page);
  await page.getByRole('tab', { name: 'Profile' }).click();
  await expect(page).toHaveURL(/\/home\/profile$/);
  await shot(page, 'hub-fresh');

  await page.getByRole('button', { name: /^General/ }).click();
  await expect(page.getByRole('switch', { name: 'Water' })).toBeVisible();
  await shot(page, 'sections-off');
  for (const name of ['Bean Roasting', 'Water', 'Graphs']) {
    const toggle = settingSwitch(page, name);
    await toggle.click();
    await expect(toggle).toBeChecked();
  }
  await shot(page, 'sections-on');
  await backToProfile(page);
  await expect(page.getByRole('button', { name: /^Water/ })).toBeVisible();
  await shot(page, 'hub-all-sections');

  await page.getByRole('button', { name: /^Grinders/ }).click();
  await page.getByRole('button', { name: 'Add grinder' }).click();
  await page.getByRole('textbox', { name: /^Name/ }).fill('Comandante C40');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Grinders 1 grinder', exact: true }),
  ).toBeVisible();
  await shot(page, 'hub-one-grinder');
});
