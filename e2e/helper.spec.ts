import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { startDone, startWith } from './support/first-run-data';
import { openFromProfile } from './support/profile';

/** The calculations of the profile: a list of the brew ratio and the water hardness. */

/** The result, a status region that follows the fields. */
function result(page: Page, name: string) {
  return page.getByRole('status').filter({ hasText: name });
}

async function openCalculator(page: Page, name: string): Promise<void> {
  await startWith(page);
  await startDone(page);
  await openFromProfile(page, 'Calculations');
  await expect(page).toHaveURL(/\/helper$/);
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click();
}

test('the brew ratio is calculated from coffee and water', async ({ page }) => {
  await openCalculator(page, 'Brew Ratio');
  await expect(page).toHaveURL(/\/helper\/brew-ratio$/);
  const coffee = page.getByRole('textbox', {
    name: 'Ground coffee weight, grams',
  });
  const water = page.getByRole('textbox', {
    name: 'Water / espresso weight, grams',
  });
  const ratio = result(page, 'Calculated Brew Ratio');
  await expect(ratio).toContainText('–');

  await coffee.fill('15');
  await expect(ratio).toContainText('–');
  await water.fill('250');
  await expect(ratio).toContainText('1:16.7');

  // A decimal comma counts as well.
  await coffee.fill('15,5');
  await expect(ratio).toContainText('1:16.1');

  await coffee.fill('');
  await expect(ratio).not.toContainText('1:');
});

test('the water hardness is calculated from calcium and magnesium', async ({
  page,
}) => {
  await openCalculator(page, 'Water Hardness');
  await expect(page).toHaveURL(/\/helper\/water-hardness$/);
  await expect(
    page.getByRole('heading', { name: 'Water Hardness', level: 1 }),
  ).toBeVisible();
  const hardness = result(page, 'Total Hardness');
  await expect(hardness).not.toContainText('°dH');

  await page
    .getByRole('textbox', { name: 'Calcium, milligrams per litre' })
    .fill('23');
  await page
    .getByRole('textbox', { name: 'Magnesium, milligrams per litre' })
    .fill('23');
  for (const value of ['8.5 °dH', '1.52 mmol/L', '152 ppm']) {
    await expect(hardness).toContainText(value);
  }
});

test('a calculator leads back to the list, the list to the profile', async ({
  page,
}) => {
  await openCalculator(page, 'Water Hardness');
  const back = (title: string) =>
    page
      .getByRole('banner')
      .filter({ hasText: title })
      .getByRole('button', { name: 'Back', exact: true });
  await back('Water Hardness').click();
  await expect(page).toHaveURL(/\/helper$/);
  await back('Calculations').click();
  await expect(page).toHaveURL(/\/home\/profile$/);
});
