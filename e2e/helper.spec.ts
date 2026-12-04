import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { startDone, startWith } from './support/first-run-data';
import { openFromProfile } from './support/profile';

/** The calculations of the profile: brew ratio and water hardness. */

/** The value of a result card, found by the name below it. */
function result(page: Page, name: string) {
  return page
    .locator('ion-card')
    .filter({ hasText: name })
    .locator('ion-card-header');
}

async function openCalculations(page: Page): Promise<void> {
  await startWith(page);
  await startDone(page);
  await openFromProfile(page, 'Calculations');
  await expect(page).toHaveURL(/\/helper\/brew-ratio$/);
}

test('the brew ratio is calculated from coffee and liquid', async ({
  page,
}) => {
  await openCalculations(page);
  const ratio = result(page, 'Calculated Brew Ratio');
  await expect(ratio).toHaveText('1 / ?');

  await page.getByRole('textbox', { name: 'Ground Coffee (gr)' }).fill('15');
  await expect(ratio).toHaveText('1 / ?');
  await page.getByRole('textbox', { name: 'Liquid (g/mL)' }).fill('250');
  await expect(ratio).toHaveText('1 / 16.67');

  await page.getByRole('textbox', { name: 'Ground Coffee (gr)' }).fill('');
  await expect(ratio).toHaveText('1 / ?');
});

test('the water hardness is calculated from calcium and magnesium', async ({
  page,
}) => {
  await openCalculations(page);
  await page.getByRole('tab', { name: 'Water' }).click();
  await expect(page).toHaveURL(/\/helper\/water-hardness$/);
  await expect(
    page.getByRole('banner').getByText('Water Hardness', { exact: true }),
  ).toBeVisible();

  const german = result(page, 'German Degree of Hardness');
  const total = result(page, 'Total Hardness');
  await expect(german).toHaveText('0.00');
  await expect(total).toHaveText('0.00');

  await page.getByRole('textbox', { name: 'Calcium content mg/l' }).fill('23');
  await page
    .getByRole('textbox', { name: 'Magnesium content mg/l' })
    .fill('23');
  await expect(german).toHaveText('8.53');
  await expect(total).toHaveText('1.52');

  // Back to the brew ratio, which is where the calculations open.
  await page.getByRole('tab', { name: 'Brew Ratio' }).click();
  await expect(page).toHaveURL(/\/helper\/brew-ratio$/);
});

test('the calculations lead back to the profile', async ({ page }) => {
  await openCalculations(page);
  await page
    .getByRole('banner')
    .filter({ hasText: 'Brew Ratio' })
    .getByRole('button', { name: 'Back', exact: true })
    .click();
  await expect(page).toHaveURL(/\/home\/profile$/);
});
