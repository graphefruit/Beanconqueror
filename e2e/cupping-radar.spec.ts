import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { dialogsClosed, showTab } from './support/beans';
import { brewAction } from './support/brew-form';
import {
  CUPPING_VALUES,
  cuppingDiagram,
  cuppingScore,
  cuppingSlider,
  cuppingTab,
  openBeanCupping,
  openBrewCupping,
  SEEDED_CUPPING,
  SEEDED_FLAVOR,
  showCuppingRadar,
  startForCupping,
  storedBeanCupping,
  storedBrewCupping,
} from './support/cupping';
import {
  detailBarButton,
  detailDefinition,
  detailGroup,
  detailName,
  detailValue,
} from './support/details';
import { toast } from './support/toast';

/**
 * Characterization of the systematic cupping of a brew and of a bean as it works today: the
 * eleven values with their badges, the score, the notes, what "Save" stores and what "Cancel"
 * drops, and the tasting card in the brew details. The aromas are in cupping-flavors.spec.ts.
 */

// Opening the dialog, waiting for the radar and saving take longer under parallel load.
test.describe.configure({ timeout: 60_000 });

const radar = (page: Page) => page.locator('cupping-radar');

test('the cupping tab shows the stored values and their score', async ({
  page,
}) => {
  await startForCupping(page, { brew: { cupping: SEEDED_CUPPING } });
  await openBrewCupping(page);
  await showCuppingRadar(page);

  for (const [key, label] of CUPPING_VALUES) {
    const slider = cuppingSlider(page, label);
    await expect(slider).toHaveAttribute(
      'aria-valuenow',
      String(SEEDED_CUPPING[key]),
    );
    await expect(slider).toHaveAttribute('aria-valuemin', '0');
    await expect(slider).toHaveAttribute('aria-valuemax', '10');
    // Each value shows above its slider with one decimal.
    await expect(
      radar(page).locator('ion-item', { hasText: label }).locator('ion-badge'),
    ).toHaveText(SEEDED_CUPPING[key].toFixed(1));
  }
  // The score adds all eleven, the cupper's correction included.
  await expect(cuppingScore(page)).toHaveText('Score: 75.5');
  await expect(
    radar(page).getByText('Cuppers Correction 4.5', { exact: true }),
  ).toBeVisible();
  await expect(radar(page).getByRole('textbox', { name: 'Notes' })).toHaveValue(
    'Juicy',
  );
});

test('changed values and notes are saved with the brew, the aromas stay', async ({
  page,
}) => {
  await startForCupping(page, {
    brew: { cupping: SEEDED_CUPPING, cupped_flavor: SEEDED_FLAVOR },
  });
  const before = await storedBrewCupping(page);
  await openBrewCupping(page);
  await showCuppingRadar(page);

  const body = cuppingSlider(page, 'Body');
  await body.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(body).toHaveAttribute('aria-valuenow', '6.2');
  await expect(
    radar(page).locator('ion-item', { hasText: 'Body' }).locator('ion-badge'),
  ).toHaveText('6.2');
  await expect(cuppingScore(page)).toHaveText('Score: 75.7');
  const correction = cuppingSlider(page, 'Cuppers Correction');
  await correction.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(
    radar(page).getByText('Cuppers Correction 4.4', { exact: true }),
  ).toBeVisible();
  await expect(cuppingScore(page)).toHaveText('Score: 75.6');
  await radar(page)
    .getByRole('textbox', { name: 'Notes' })
    .fill('Juicy, long finish');

  // The values survive a visit to the aroma tab.
  await showTab(cuppingTab(page, 'Aroma'));
  await expect(radar(page)).toHaveCount(0);
  await showCuppingRadar(page);
  await expect(body).toHaveAttribute('aria-valuenow', '6.2');
  await expect(cuppingScore(page)).toHaveText('Score: 75.6');

  await page.getByRole('button', { name: 'Save' }).click();
  await expect(toast(page, 'Brew has been edited')).toBeVisible();
  await dialogsClosed(page);
  const after = await storedBrewCupping(page);
  expect(after.cupped_flavor).toEqual(before.cupped_flavor);
  expect(after.cupping).toEqual({
    ...SEEDED_CUPPING,
    body: expect.closeTo(6.2, 5),
    cuppers_correction: expect.closeTo(4.4, 5),
    notes: 'Juicy, long finish',
  });
});

test('cancel and the back button drop the changes', async ({ page }) => {
  await startForCupping(page, { brew: { cupping: SEEDED_CUPPING } });
  const before = await storedBrewCupping(page);

  for (const leave of ['Cancel', 'Back'] as const) {
    await openBrewCupping(page);
    await showCuppingRadar(page);
    await cuppingSlider(page, 'Finish').focus();
    await page.keyboard.press('ArrowRight');
    await expect(cuppingScore(page)).toHaveText('Score: 75.6');
    await radar(page).getByRole('textbox', { name: 'Notes' }).fill('Flat');
    await page.getByRole('button', { name: leave, exact: true }).click();
    await dialogsClosed(page);
    await expect(toast(page, 'Brew has been edited')).toHaveCount(0);
    expect(await storedBrewCupping(page)).toEqual(before);
  }

  await openBrewCupping(page);
  await showCuppingRadar(page);
  await expect(cuppingSlider(page, 'Finish')).toHaveAttribute(
    'aria-valuenow',
    '7',
  );
  await expect(cuppingScore(page)).toHaveText('Score: 75.5');
});

test('a brew that was never cupped starts at zero and shows no tasting card', async ({
  page,
}) => {
  await startForCupping(page);
  await brewAction(page, 'Details');
  await expect(detailName(page)).toBeVisible();
  await expect(detailValue(page, 'Tasting')).toHaveCount(0);
  await expect(detailValue(page, 'Cupping note')).toHaveCount(0);
  await detailBarButton(page, 'Back').click();
  await dialogsClosed(page);

  await openBrewCupping(page);
  await showCuppingRadar(page);
  for (const [, label] of CUPPING_VALUES) {
    await expect(cuppingSlider(page, label)).toHaveAttribute(
      'aria-valuenow',
      '0',
    );
  }
  await expect(cuppingScore(page)).toHaveText('Score: 0.0');
  await expect(
    radar(page).getByText('Cuppers Correction 0.0', { exact: true }),
  ).toBeVisible();
  await expect(radar(page).getByRole('textbox', { name: 'Notes' })).toHaveValue(
    '',
  );
});

test('the brew details show a cupped brew with its notes and aromas', async ({
  page,
}) => {
  await startForCupping(page, {
    brew: { cupping: SEEDED_CUPPING, cupped_flavor: SEEDED_FLAVOR },
  });
  await brewAction(page, 'Details');
  const result = detailGroup(page, 'Result');
  await expect(detailValue(page, 'Cupping note', result)).toHaveText('Juicy');
  for (const aroma of ['Hibiscus', 'Lime', 'Green apple']) {
    await expect(detailValue(page, 'Aromas', result)).toContainText(aroma);
  }
  // The tasting opens its diagram only to read.
  await detailDefinition(page, 'Tasting', result)
    .getByRole('button', { name: 'Cupping chart' })
    .click();
  await expect(cuppingDiagram(page)).toBeVisible();
  await expect(cuppingScore(page)).toHaveText(/^Score: [1-9]/);
  await expect(radar(page).getByRole('slider')).toHaveCount(0);
  await expect(radar(page).getByRole('textbox')).toHaveCount(0);
});

test('a bean is cupped in the same dialog and saved on the bean', async ({
  page,
}) => {
  await startForCupping(page, {
    bean: { cupping: SEEDED_CUPPING, cupped_flavor: SEEDED_FLAVOR },
  });
  const brewBefore = await storedBrewCupping(page);
  const beanBefore = await storedBeanCupping(page);
  await openBeanCupping(page);

  await expect(
    page.getByRole('heading', { level: 1, name: 'Tasting' }),
  ).toBeVisible();
  await expect(page.locator('brew-cupping ion-card ion-label')).toHaveText([
    'Hibiscus',
    'Green apple',
    'Lime',
  ]);
  await page
    .locator('brew-cupping')
    .getByRole('button', { name: 'Remove aroma: Lime' })
    .click();
  await showCuppingRadar(page);
  await expect(cuppingScore(page)).toHaveText('Score: 75.5');
  await cuppingSlider(page, 'Sweetness').focus();
  await page.keyboard.press('ArrowRight');
  await expect(cuppingScore(page)).toHaveText('Score: 75.6');

  await page.getByRole('button', { name: 'Save' }).click();
  // The bean's tasting reports a brew as edited.
  await expect(toast(page, 'Brew has been edited')).toBeVisible();
  await dialogsClosed(page);
  expect(await storedBeanCupping(page)).toEqual({
    cupping: { ...SEEDED_CUPPING, sweetness: expect.closeTo(8.6, 5) },
    cupped_flavor: {
      ...beanBefore.cupped_flavor,
      predefined_flavors: { '11': true },
    },
  });
  expect(await storedBrewCupping(page)).toEqual(brewBefore);
});
