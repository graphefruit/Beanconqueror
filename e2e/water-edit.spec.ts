import { expect, test } from './fixtures';
import { pressHardwareBack } from './support/back-button';
import { dialogsClosed, showTab } from './support/beans';
import { readStoredValue } from './support/stored-values';
import { toast } from './support/toast';
import {
  createWaterDataSet,
  startWithWaters,
  storedWater,
  storedWaters,
  TAP_NOTE,
  waterAction,
  waterCard,
  waterField,
  waterNames,
  WATERS,
  waterSegment,
} from './support/waters';

/**
 * Characterization of editing a water as it works today: what "Save" stores, archiving from the
 * dialog, and that leaving the dialog drops the changes without a question.
 */

const MINERALS = [
  'General hardness (GH)',
  'Total alkalinity (KH)',
  'Calcium (Ca)',
  'Magnesium (Mg)',
  'Sodium (Na)',
  'Potassium (K)',
  'Sulfate (SO4)',
  'Chloride (Cl)',
  'Total dissolved solids (TDS)',
];

test('the dialog shows the water with its minerals and units', async ({
  page,
}) => {
  await startWithWaters(page);

  await waterAction(page, WATERS.tap, 'Edit');
  await expect(page.getByRole('dialog', { name: 'Edit' })).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Edit' }),
  ).toBeVisible();
  for (const heading of ['General', 'Water information']) {
    await expect(
      page.getByRole('heading', { level: 2, name: heading }),
    ).toBeVisible();
  }
  await expect(waterField(page, 'Name*')).toHaveValue(WATERS.tap);
  await expect(waterField(page, 'Notes')).toHaveValue(TAP_NOTE);
  await expect(
    page.getByRole('checkbox', { name: 'Archived?' }),
  ).not.toBeChecked();
  // Read from top to bottom, chloride comes after sulfate.
  const values = await Promise.all(
    MINERALS.map((name) => waterField(page, name).inputValue()),
  );
  expect(values).toEqual(['8.5', '5', '40', '12', '6', '2', '30', '20', '150']);
  // Ionic moves the aria-label from the select to its inner button.
  const unitButton = (field: string) =>
    page.getByRole('button', { name: `Unit of ${field},` });
  const unit = (field: string) =>
    page
      .locator('app-water-edit ion-select')
      .filter({ has: unitButton(field) });
  await expect(unit('General hardness (GH)')).toHaveJSProperty('value', 'DH');
  await expect(unit('Calcium (Ca)')).toHaveJSProperty('value', 'MG_L');
  // TDS has only the one unit.
  await expect(unitButton('Total dissolved solids (TDS)')).toBeDisabled();
  await expect(
    page.getByRole('button', { name: /^Unit of /, disabled: true }),
  ).toHaveCount(1);
});

test('saving an edited water stores the dialog values', async ({ page }) => {
  const data = createWaterDataSet();
  await startWithWaters(page, data);
  const before = data.WATER.find((water) => water.name === WATERS.tap)!;

  await waterAction(page, WATERS.tap, 'Edit');
  await waterField(page, 'Name*').fill('Tap water 2');
  await waterField(page, 'Notes').fill('Softened');
  await waterField(page, 'Calcium (Ca)').fill('42');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(toast(page, 'Water has been edited')).toBeVisible();
  await dialogsClosed(page);
  await expect(waterCard(page, 'Tap water 2')).toBeVisible();
  await expect(waterCard(page, WATERS.tap)).toHaveCount(0);

  const device = await readStoredValue<{ device_id: string }>(page, 'DEVICE');
  expect(await storedWater(page, 'Tap water 2')).toEqual({
    ...before,
    name: 'Tap water 2',
    note: 'Softened',
    // Leaving the field turns the typed text into a number.
    calcium: 42,
    config: {
      ...before.config,
      rev: 1,
      updated_at: expect.any(Number),
      updated_by: device?.device_id,
    },
  });
  // No other water was written.
  expect(
    (await storedWaters(page)).filter(
      (water) => water.config.uuid !== before.config.uuid,
    ),
  ).toEqual(data.WATER.filter((water) => water !== before));
});

test('a water without a name is not saved', async ({ page }) => {
  const data = createWaterDataSet();
  await startWithWaters(page, data);

  await waterAction(page, WATERS.bottled, 'Edit');
  await waterField(page, 'Name*').fill('');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(waterField(page, 'Name*')).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  await expect(page.getByRole('dialog', { name: 'Edit' })).toBeVisible();
  expect(await storedWaters(page)).toEqual(data.WATER);
});

test('cancelling, the back key and the back button drop the changes without a question', async ({
  page,
}) => {
  const data = createWaterDataSet();
  await startWithWaters(page, data);
  const leave = [
    () => page.getByRole('button', { name: 'Cancel' }).click(),
    () => pressHardwareBack(page),
    () => page.getByRole('button', { name: 'Back', exact: true }).click(),
  ];

  for (const way of leave) {
    await waterAction(page, WATERS.bottled, 'Edit');
    await waterField(page, 'Name*').fill('Dropped');
    await way();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await dialogsClosed(page);
    await expect(waterCard(page, WATERS.bottled)).toBeVisible();
    await expect(waterCard(page, 'Dropped')).toHaveCount(0);
  }
  expect(await storedWaters(page)).toEqual(data.WATER);
});

test('ticking "Archived?" in the dialog moves the water to the archive', async ({
  page,
}) => {
  await startWithWaters(page);

  await waterAction(page, WATERS.spring, 'Edit');
  await page.getByRole('checkbox', { name: 'Archived?' }).click();
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(toast(page, 'Water has been edited')).toBeVisible();
  await dialogsClosed(page);
  expect(await waterNames(page)).toEqual([WATERS.bottled, WATERS.tap]);
  expect((await storedWater(page, WATERS.spring))?.finished).toBe(true);
  await showTab(waterSegment(page, 'Archive'));
  expect(await waterNames(page)).toEqual([WATERS.spring, WATERS.archived]);

  // Taken back the same way.
  await waterAction(page, WATERS.spring, 'Edit');
  await page.getByRole('checkbox', { name: 'Archived?' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await dialogsClosed(page);
  expect(await waterNames(page)).toEqual([WATERS.archived]);
  expect((await storedWater(page, WATERS.spring))?.finished).toBe(false);
});

test('a long press on a card opens the water for editing', async ({ page }) => {
  await startWithWaters(page);

  // The edit dialog opens while the finger is still down and hides the card
  // from locators, so the touch ends on the element found before.
  const card = await waterCard(page, WATERS.bottled)
    .locator('ion-card')
    .elementHandle();
  await card.dispatchEvent('touchstart');
  await page.clock.runFor(600);
  await card.dispatchEvent('touchend');

  await expect(page.getByRole('dialog', { name: 'Edit' })).toBeVisible();
  await expect(waterField(page, 'Name*')).toHaveValue(WATERS.bottled);
});
