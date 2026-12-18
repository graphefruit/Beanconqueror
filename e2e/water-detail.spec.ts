import { expect, test } from './fixtures';
import { dialogsClosed } from './support/beans';
import { detailBarButton, detailTitle } from './support/details';
import { sheetEntryNames } from './support/list-cards';
import {
  createWaterDataSet,
  startWithWaters,
  waterBarAction,
  waterDetailPage,
  WATERS,
} from './support/waters';

/**
 * The page of a water (V4 K3): hardness, alkalinity and dissolved solids,
 * the minerals as values, the brews with the water and the photo; Edit and
 * "…" in its head.
 */

test('shows the values of the water and the SCA hint, the minerals as values; Edit opens the form', async ({
  page,
}) => {
  await startWithWaters(page);
  await waterBarAction(page, WATERS.tap, 'Details');

  await expect(
    waterDetailPage(page).getByRole('heading', { level: 2, name: WATERS.tap }),
  ).toBeVisible();
  // "150 ppm" is in the opened card of the list in the stack, too.
  for (const value of ['8.5 °dH', '5 °dH']) {
    await expect(
      page.getByText(value, { exact: true }).filter({ visible: true }),
    ).toBeVisible();
  }
  // KH 5 °dH are 89 ppm (V4 K3).
  await expect(
    page.getByText('KH above the SCA recommendation (40–75 ppm)'),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 2, name: /^Minerals/ }),
  ).toBeVisible();
  // Values, not buttons: they change through Edit (V4 C3).
  await expect(page.getByRole('button', { name: /^Calcium/ })).toHaveCount(0);
  await expect(
    page.getByText('Calcium, 40 milligrams per litre', { exact: true }),
  ).toBeAttached();

  // The bar of all details: the kind as its title, Edit named with it.
  await expect(detailTitle(page, waterDetailPage(page))).toHaveText('Water');
  await detailBarButton(page, 'Edit', waterDetailPage(page)).click();
  await expect(page.getByRole('dialog', { name: 'Edit water' })).toBeVisible();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await dialogsClosed(page);
});

test('"Brews with this water" lists its brews, and the sheet has no details', async ({
  page,
}) => {
  await startWithWaters(page);
  await waterBarAction(page, WATERS.bottled, 'Details');

  await page
    .getByRole('button', { name: /^Brews with this water, 3 brews/ })
    .click();
  await expect(page.getByRole('dialog', { name: 'Brews' })).toBeVisible();
  await page.keyboard.press('Escape');
  await dialogsClosed(page);

  // The list stays in the stack below, with the opened card's "…".
  await page
    .getByRole('button', { name: `More actions for ${WATERS.bottled}` })
    .filter({ visible: true })
    .last()
    .click();
  expect(await sheetEntryNames(page)).toEqual([
    'Edit',
    'Show brews, 3',
    'Duplicate',
    'Archive',
    'Delete',
  ]);
});

test('archiving from the page goes back to the list', async ({ page }) => {
  await startWithWaters(page);
  await waterBarAction(page, WATERS.spring, 'Details');
  await expect(
    waterDetailPage(page).getByRole('heading', {
      level: 2,
      name: WATERS.spring,
    }),
  ).toBeVisible();

  await page
    .getByRole('button', { name: `More actions for ${WATERS.spring}` })
    .filter({ visible: true })
    .last()
    .click();
  await page.getByRole('menuitem', { name: 'Archive', exact: true }).click();

  await expect(
    page.getByRole('button', { name: 'Add water', exact: true }),
  ).toBeVisible();
});

test('the first photo is shown above the name', async ({ page, baseURL }) => {
  const data = createWaterDataSet();
  data.WATER.find((water) => water.name === WATERS.tap)!.attachments = [
    `${baseURL}/assets/img/water-presets/empirical-water-spring.png`,
  ];
  await startWithWaters(page, data);
  await waterBarAction(page, WATERS.tap, 'Details');

  await expect(
    page.getByRole('button', {
      name: `Photo 1 of 1 of the water ${WATERS.tap}, show full screen`,
    }),
  ).toBeVisible();
});
