import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { BEAN_TEST_NOW, dialogsClosed } from './support/beans';
import { chooseInBrewSelect, openAddBrew, saveBrew } from './support/brew-form';
import { seedDatabase } from './support/seed';
import { readStoredValue } from './support/stored-values';
import { createWaterDataSet, openWaterPage, WATERS } from './support/waters';

/**
 * Characterization of choosing a water as it works today: the chooser of the brew form (one
 * current water) and the one of the brew filter (several waters).
 */

const waterSelect = (page: Page) =>
  page.getByRole('button', { name: /^Water, / });

async function startInBrewForm(
  page: Page,
  data: object,
  throughWaterPage = false,
): Promise<void> {
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, data);
  await page.goto('/');
  if (throughWaterPage) {
    // The legacy water page sorted the list it shared with the chooser.
    await openWaterPage(page);
    await page.getByRole('tab', { name: /^Brews/ }).click();
  }
  await openAddBrew(page);
}

async function openWaterChooser(page: Page): Promise<void> {
  await expect(async () => {
    if (await waterSelect(page).isVisible()) {
      await waterSelect(page).dispatchEvent('click');
    }
    await expect(page.getByRole('radio').first()).toBeVisible({
      timeout: 3000,
    });
  }).toPass();
}

test('the brew form offers the current waters by name after the water page', async ({
  page,
}) => {
  const data = createWaterDataSet();
  await startInBrewForm(page, data, true);
  // Without "use last water" the field starts empty.
  await expect(waterSelect(page)).not.toHaveAccessibleName(
    new RegExp(`${WATERS.tap}|${WATERS.bottled}`),
  );

  await openWaterChooser(page);
  await expect(
    page.getByRole('dialog', { name: 'Select water' }),
  ).toBeVisible();
  // Ionic puts the content of a dialog into it through a slot, so it is found by element.
  const chooser = page.locator('app-water-modal-select');
  // No archive tab: the brew form leaves the archived waters out.
  await expect(chooser.getByRole('tab')).toHaveCount(1);
  await expect(chooser.getByRole('tab')).toHaveAccessibleName('Current');
  // By name like the water page; stored first is "Tap water".
  await expect(chooser.locator('.choice-label')).toHaveText([
    WATERS.bottled,
    WATERS.spring,
    WATERS.tap,
  ]);
  await expect(chooser.getByRole('radio', { checked: true })).toHaveCount(0);

  // Cancel keeps the field empty.
  await chooser.getByRole('button', { name: 'Cancel' }).click();
  await expect(chooser).toHaveCount(0);

  await chooseInBrewSelect(page, 'Water', WATERS.bottled);
  await expect(waterSelect(page)).toHaveAccessibleName(
    `Water, ${WATERS.bottled}`,
  );
  await saveBrew(page);
  const brews =
    (await readStoredValue<{ water: string; config: { uuid: string } }[]>(
      page,
      'BREWS',
    )) ?? [];
  const added = brews.find(
    (brew) =>
      !data.BREWS.some((seeded) => seeded.config.uuid === brew.config.uuid),
  );
  expect(added?.water).toBe(
    data.WATER.find((water) => water.name === WATERS.bottled)!.config.uuid,
  );
});

test('without a current water the field of the brew form is disabled', async ({
  page,
}) => {
  const data = createWaterDataSet();
  await startInBrewForm(page, {
    ...data,
    WATER: data.WATER.map((water) => ({ ...water, finished: true })),
  });

  await expect(waterSelect(page)).toBeDisabled();
});

test('the brew filter chooses several waters', async ({ page }) => {
  const data = createWaterDataSet();
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, data);
  await page.goto('/');
  await page.getByRole('tab', { name: /^Brews/ }).click();
  await page
    .getByRole('button', { name: 'Filter brews' })
    .filter({ visible: true })
    .click();
  const select = page.locator('ion-select[appentitypicker="water"]');
  await expect(select).toBeVisible();

  await select.click();
  await expect(
    page.getByRole('dialog', { name: 'Select waters' }),
  ).toBeVisible();
  const chooser = page.locator('app-water-modal-select');
  // The filter of the current brews leaves the archived waters out as well.
  await expect(chooser.getByRole('tab')).toHaveCount(1);
  await expect(chooser.getByRole('checkbox')).toHaveCount(3);
  await expect(chooser.locator('.choice-label')).toHaveText([
    WATERS.bottled,
    WATERS.spring,
    WATERS.tap,
  ]);
  await chooser.getByRole('checkbox', { name: WATERS.tap }).click();
  await chooser.getByRole('checkbox', { name: WATERS.bottled }).click();
  await chooser.getByRole('button', { name: 'Choose', exact: true }).click();
  await expect(chooser).toHaveCount(0);

  // By name like the list, also without a visit to the water page, never in the order of the
  // taps.
  await expect(select).toContainText(`${WATERS.bottled}, ${WATERS.tap}`);
  await select.click();
  await expect(
    chooser.getByRole('checkbox', { name: WATERS.bottled }),
  ).toBeChecked();
  await expect(
    chooser.getByRole('checkbox', { name: WATERS.spring }),
  ).not.toBeChecked();
  await chooser.getByRole('button', { name: 'Cancel' }).click();
  await expect(chooser).toHaveCount(0);
  await page.keyboard.press('Escape');
  await dialogsClosed(page);
});

test('the brew filter has no water field while the water section is off', async ({
  page,
}) => {
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, createWaterDataSet({ show_water_section: false }));
  await page.goto('/');
  await page.getByRole('tab', { name: /^Brews/ }).click();
  await page
    .getByRole('button', { name: 'Filter brews' })
    .filter({ visible: true })
    .click();
  await expect(
    page.locator('ion-select[appentitypicker="mill"]'),
  ).toBeVisible();

  await expect(page.locator('ion-select[appentitypicker="water"]')).toHaveCount(
    0,
  );
  await page.keyboard.press('Escape');
  await dialogsClosed(page);
});
