import { expect, test } from './fixtures';
import { expectNoAxeViolations } from './support/axe';
import { dialogsClosed } from './support/beans';
import {
  detailBarButton,
  detailDefinition,
  detailTitle,
} from './support/details';
import { sheetEntryNames } from './support/list-cards';
import {
  createWaterDataSet,
  startWithWaters,
  waterBarAction,
  waterDetailPage,
  WATERS,
} from './support/waters';

/**
 * The page of a water: hardness, alkalinity and dissolved solids,
 * the minerals as values, the brews with the water and the photo; Edit and
 * "…" in its head.
 */

test('shows the values of the water and the SCA hint, the minerals as values; Edit opens the form', async ({
  page,
}) => {
  await startWithWaters(page);
  await waterBarAction(page, WATERS.tap, 'All details');

  await expect(
    waterDetailPage(page).getByRole('heading', { level: 2, name: WATERS.tap }),
  ).toBeVisible();
  // They are on the card of the list in the stack, too.
  for (const value of ['8.5\u00a0°dH', '5\u00a0°dH']) {
    await expect(
      waterDetailPage(page).getByText(value, { exact: true }),
    ).toBeVisible();
  }
  // In the unit of the water.
  await expect(
    page.getByText('KH above the SCA recommendation (2.2–4.2 °dH)'),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 2, name: /^Minerals/ }),
  ).toBeVisible();
  // Values, not buttons: they change through Edit.
  await expect(page.getByRole('button', { name: /^Calcium/ })).toHaveCount(0);
  await expect(
    detailDefinition(page, 'Calcium', waterDetailPage(page)),
  ).toContainText('40 milligrams per litre');
  // One brew with 250 g of water.
  await expect(
    page.getByRole('button', { name: /^Brews ?, last used .+, 1$/ }),
  ).toBeVisible();
  await expect(page.getByText(/0\.3\u00a0l used$/)).toBeVisible();
  await expectNoAxeViolations(page);

  // The bar of all details: the kind as its title, Edit named with it.
  await expect(detailTitle(page, waterDetailPage(page))).toHaveText('Water');
  await detailBarButton(page, 'Edit', waterDetailPage(page)).click();
  await expect(page.getByRole('dialog', { name: 'Edit water' })).toBeVisible();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await dialogsClosed(page);
});

test('"Brews" lists the brews with the water, and the sheet has no details', async ({
  page,
}) => {
  await startWithWaters(page);
  await waterBarAction(page, WATERS.bottled, 'All details');

  await page
    .getByRole('button', { name: /^Brews ?, last used .+, 3$/ })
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
    'Brews, 3',
    'Duplicate',
    'Archive',
    'Delete',
  ]);
});

test('archiving from the page goes back to the list', async ({ page }) => {
  await startWithWaters(page);
  await waterBarAction(page, WATERS.spring, 'All details');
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

test('the first photo is shown in the head, and else can be added', async ({
  page,
  baseURL,
}) => {
  const data = createWaterDataSet();
  data.WATER.find((water) => water.name === WATERS.tap)!.attachments = [
    `${baseURL}/assets/img/water-presets/empirical-water-spring.png`,
  ];
  await startWithWaters(page, data);
  await waterBarAction(page, WATERS.bottled, 'All details');
  // The pack of its profile is no photo of its own.
  await expect(
    waterDetailPage(page).getByRole('button', { name: 'Add Photo' }),
  ).toBeVisible();
  await detailBarButton(page, 'Back', waterDetailPage(page)).click();

  await waterBarAction(page, WATERS.tap, 'All details');

  await expect(
    page.getByRole('button', {
      name: `Photo 1 of 1 of the water ${WATERS.tap}, show full screen`,
    }),
  ).toBeVisible();
  await expect(
    waterDetailPage(page).getByRole('button', { name: 'Add Photo' }),
  ).toHaveCount(0);
});
