import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { dialogsClosed } from './support/beans';
import { toast } from './support/toast';
import {
  createWaterDataSet,
  startWithWaters,
  storedWater,
  storedWaters,
  waterCard,
  waterField,
  waterNames,
  WATERS,
} from './support/waters';

/**
 * Adding a water (V4 K3): the profiles come first, custom water on top, the
 * profiles of Third Wave Water and the others with their pictures and
 * values; a profile fills in the form, "Save" stores it. Closing with input
 * asks first.
 */

async function openAddWater(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Add water', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'New water' })).toBeVisible();
}

test('the profiles come first, each with its picture and values', async ({
  page,
}) => {
  await startWithWaters(page);
  await openAddWater(page);

  await expect(
    page.getByRole('button', {
      name: 'Custom water, Values from your supplier or the label',
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Third Wave Water' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 2, name: 'More water profiles' }),
  ).toBeVisible();
  const glacial = page.getByRole('button', {
    name: /^empirical water GLACIAL, General hardness \(GH\)\s34\.6, Total alkalinity \(KH\)\s29\.4 milligrams per litre, Total dissolved solids \(TDS\) 70\.2 parts per million$/,
  });
  await expect(glacial).toBeVisible();
  // The packing pictures of the profiles stay as they are.
  await expect(glacial.locator('app-thumb img')).toHaveAttribute(
    'src',
    'assets/img/empirical_water_glacial.png',
  );
  await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(0);
});

test('a profile fills in the form and is stored with its minerals', async ({
  page,
}) => {
  const data = createWaterDataSet();
  await startWithWaters(page, data);
  await openAddWater(page);

  await page
    .getByRole('button', { name: /^Third Wave Water - Classic Light Roast/ })
    .click();
  await expect(waterField(page, 'Name')).toHaveValue(
    'Third Wave Water - Classic Light Roast Profile',
  );
  await expect(waterField(page, 'Calcium (Ca) mg/L')).toHaveValue('45');
  // The photo row of every form (Brain 2.x).
  await expect(page.getByRole('button', { name: 'Add Photo' })).toBeVisible();
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(toast(page, 'Water added successfully')).toBeVisible();
  await dialogsClosed(page);
  await expect(
    waterCard(page, 'Third Wave Water - Classic Light Roast Profile'),
  ).toBeVisible();
  expect(
    await storedWater(page, 'Third Wave Water - Classic Light Roast Profile'),
  ).toEqual(
    expect.objectContaining({
      type: 'THIRD_WAVE_WATER_CLASSIC_LIGHT_ROAST_PROFILE',
      general_hardness: 220,
      total_alkalinity: 35,
      calcium: 45,
      magnesium: 95,
      sodium: 10,
      potassium: 0,
      tds: 150,
      general_hardness_type: 'MG_L',
      chloride_type: 'UNKNOWN',
      tds_type: 'PPM',
      note: 'https://thirdwavewater.com/',
      finished: false,
      attachments: [],
    }),
  );
  expect(await storedWaters(page)).toHaveLength(data.WATER.length + 1);
});

test('a custom water is stored with what was typed and the unit chosen', async ({
  page,
}) => {
  await startWithWaters(page);
  await openAddWater(page);
  await page.getByRole('button', { name: /^Custom water,/ }).click();

  await waterField(page, 'Name').fill('Volvic');
  await waterField(page, 'Calcium (Ca) Unknown').fill('11,5');
  await page
    .getByRole('button', { name: 'Unit of Calcium (Ca), Unknown' })
    .click();
  await page.getByRole('radio', { name: 'mg/L' }).click();
  await expect(waterField(page, 'Calcium (Ca) mg/L')).toHaveValue('11,5');
  await page.getByRole('button', { name: 'Save' }).click();

  await dialogsClosed(page);
  await expect.poll(() => waterNames(page)).toContain('Volvic');
  expect(await storedWater(page, 'Volvic')).toEqual(
    expect.objectContaining({
      type: 'CUSTOM_WATER',
      calcium: 11.5,
      calcium_type: 'MG_L',
      general_hardness: 0,
      general_hardness_type: 'UNKNOWN',
    }),
  );
});

test('a water without a name is not added, and closing with input asks first', async ({
  page,
}) => {
  const data = createWaterDataSet();
  await startWithWaters(page, data);
  await openAddWater(page);
  await page.getByRole('button', { name: /^Custom water,/ }).click();

  await waterField(page, 'Total dissolved solids (TDS) ppm').fill('120');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(waterField(page, 'Name')).toHaveAttribute(
    'aria-invalid',
    'true',
  );

  await page.getByRole('button', { name: 'Close', exact: true }).click();
  const question = page.getByRole('alertdialog');
  await question.getByRole('button', { name: 'No', exact: true }).click();
  await expect(question).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: 'New water' })).toBeVisible();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await question.getByRole('button', { name: 'Yes', exact: true }).click();
  await dialogsClosed(page);
  expect(await storedWaters(page)).toEqual(data.WATER);
  expect(await waterNames(page)).toEqual([
    WATERS.bottled,
    WATERS.spring,
    WATERS.tap,
  ]);
});
