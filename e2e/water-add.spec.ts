import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { dialogsClosed } from './support/beans';
import { readStoredValue } from './support/stored-values';
import { toast } from './support/toast';
import {
  createWaterDataSet,
  startWithWaters,
  storedWaters,
  waterField,
  waterNames,
  WATERS,
} from './support/waters';

/**
 * Characterization of adding a water as it works today: a dialog offers the recipes and a custom
 * water; a sheet asks for the name and stores the minerals of the recipe. Notes, minerals and
 * photos of a custom water come only with editing.
 */

const typeCards = (page: Page) => page.locator('app-water-add ion-card');

async function openAddWater(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Add water recipe' }).click();
  await expect(page.getByRole('dialog', { name: 'Add water' })).toBeVisible();
  await expect(typeCards(page)).toHaveCount(10);
}

/** Picks a card of the dialog and waits until the sheet has finished sliding in. */
async function chooseType(page: Page, name: string): Promise<void> {
  await typeCards(page).filter({ hasText: name }).click();
  await page.getByRole('button', { name: 'Save' }).click({ trial: true });
}

test('the dialog offers a custom water and the known recipes', async ({
  page,
}) => {
  const data = createWaterDataSet();
  await startWithWaters(page, data);

  await openAddWater(page);
  expect(
    (await typeCards(page).allInnerTexts()).map((text) => text.trim()),
  ).toEqual([
    'Custom water',
    'Third Wave Water - Classic Light Roast Profile',
    'Third Wave Water - Medium Roast Profile',
    'Third Wave Water - Dark Roast Profile',
    'Third Wave Water - Espresso Machine Profile',
    'Third Wave Water -Cold Brew Profile',
    'Third Wave Water - Low Acid Profile',
    'Pure Coffee Water',
    'empirical water SPRING',
    'empirical water GLACIAL',
  ]);

  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await dialogsClosed(page);
  expect(await storedWaters(page)).toEqual(data.WATER);
});

test('a recipe is added with its name and minerals', async ({ page }) => {
  const data = createWaterDataSet();
  await startWithWaters(page, data);

  await openAddWater(page);
  await chooseType(page, 'Pure Coffee Water');
  // The sheet has neither a title nor a name; the recipe fills in the name.
  await expect(waterField(page, 'Name*')).toHaveValue('Pure Coffee Water');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(toast(page, 'Water added successfully')).toBeVisible();
  // The sheet and the dialog of the recipes close together.
  await dialogsClosed(page);
  expect(await waterNames(page)).toEqual([
    WATERS.bottled,
    WATERS.spring,
    'Pure Coffee Water',
    WATERS.tap,
  ]);

  const device = await readStoredValue<{ device_id: string }>(page, 'DEVICE');
  const stored = await storedWaters(page);
  expect(stored.slice(0, -1)).toEqual(data.WATER);
  expect(stored.at(-1)).toEqual({
    name: 'Pure Coffee Water',
    note: 'https://www.purecoffeewater.com/',
    finished: false,
    attachments: [],
    type: 'PURE_COFFEE_WATER',
    general_hardness: 65,
    general_hardness_type: 'MG_L',
    total_alkalinity: 45,
    total_alkalinity_type: 'MG_L',
    calcium: 0,
    calcium_type: 'MG_L',
    magnesium: 16,
    magnesium_type: 'MG_L',
    sodium: 21,
    sodium_type: 'MG_L',
    potassium: 0,
    potassium_type: 'MG_L',
    chloride: 0,
    chloride_type: 'UNKNOWN',
    sulfate: 0,
    sulfate_type: 'UNKNOWN',
    tds: 110,
    tds_type: 'PPM',
    config: {
      uuid: expect.any(String),
      unix_timestamp: expect.any(Number),
      created_at: expect.any(Number),
      updated_at: expect.any(Number),
      rev: 1,
      updated_by: device?.device_id,
    },
  });
});

test('a custom water is added with its name only', async ({ page }) => {
  const data = createWaterDataSet();
  await startWithWaters(page, data);

  await openAddWater(page);
  await chooseType(page, 'Custom water');
  await expect(waterField(page, 'Name*')).toHaveValue('');
  await waterField(page, 'Name*').fill('Mineral water');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(toast(page, 'Water added successfully')).toBeVisible();
  await dialogsClosed(page);
  const added = (await storedWaters(page)).at(-1);
  expect(added).toEqual(
    expect.objectContaining({
      name: 'Mineral water',
      note: '',
      type: 'CUSTOM_WATER',
      general_hardness: 0,
      general_hardness_type: 'UNKNOWN',
      tds: 0,
      tds_type: 'PPM',
    }),
  );
});

test('a water without a name is not added, and cancelling returns to the recipes', async ({
  page,
}) => {
  const data = createWaterDataSet();
  await startWithWaters(page, data);

  await openAddWater(page);
  await chooseType(page, 'Custom water');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(waterField(page, 'Name*')).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  await expect(
    page.locator('water-add-type').getByText('Please enter a name.'),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('water-add-type')).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: 'Add water' })).toBeVisible();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await dialogsClosed(page);
  expect(await storedWaters(page)).toEqual(data.WATER);
});
