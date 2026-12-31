import { expect, test } from './fixtures';
import { pressHardwareBack } from './support/back-button';
import { dialogsClosed } from './support/beans';
import { readStoredValue } from './support/stored-values';
import { toast } from './support/toast';
import {
  createWaterDataSet,
  startWithWaters,
  storedWater,
  storedWaters,
  TAP_NOTE,
  waterAction,
  waterBarAction,
  waterCard,
  waterField,
  WATERS,
} from './support/waters';

/**
 * Editing and duplicating a water: what "Save" stores, rewriting
 * only the values that were changed, and the question before dropping
 * changes.
 */

test('saving an edited water stores only the changed values', async ({
  page,
}) => {
  const data = createWaterDataSet();
  await startWithWaters(page, data);
  const before = data.WATER.find((water) => water.name === WATERS.tap)!;

  await waterBarAction(page, WATERS.tap, 'Edit');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Edit water' }),
  ).toBeVisible();
  await expect(waterField(page, 'Name')).toHaveValue(WATERS.tap);
  await expect(
    waterField(page, 'General hardness, degrees of German hardness'),
  ).toHaveValue('8.5');
  await expect(waterField(page, 'Calcium, milligrams per litre')).toHaveValue(
    '40',
  );
  await expect(waterField(page, 'Notes')).toHaveValue(TAP_NOTE);
  // KH 5 °dH is above the SCA recommendation, said with the field.
  await expect(
    waterField(page, 'Total alkalinity, degrees of German hardness'),
  ).toHaveAccessibleDescription(
    'KH above the SCA recommendation (2.2 to 4.2 degrees of German hardness)',
  );
  // Archiving is in the sheet, not in the form.
  await expect(page.getByRole('checkbox', { name: 'Archived?' })).toHaveCount(
    0,
  );

  await waterField(page, 'Name').fill('Tap water 2');
  await waterField(page, 'Magnesium, milligrams per litre').fill('14,5');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(toast(page, 'Water has been edited')).toBeVisible();
  await dialogsClosed(page);
  await expect(waterCard(page, 'Tap water 2')).toBeVisible();

  const device = await readStoredValue<{ device_id: string }>(page, 'DEVICE');
  expect(await storedWater(page, 'Tap water 2')).toEqual({
    ...before,
    name: 'Tap water 2',
    magnesium: 14.5,
    config: {
      ...before.config,
      rev: 1,
      updated_at: expect.any(Number),
      updated_by: device?.device_id,
    },
  });
  expect(
    (await storedWaters(page)).filter(
      (water) => water.config.uuid !== before.config.uuid,
    ),
  ).toEqual(data.WATER.filter((water) => water !== before));
});

test('a water without a name is not saved', async ({ page }) => {
  const data = createWaterDataSet();
  await startWithWaters(page, data);

  await waterBarAction(page, WATERS.tap, 'Edit');
  await waterField(page, 'Name').fill('  ');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(waterField(page, 'Name')).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  expect(await storedWaters(page)).toEqual(data.WATER);
});

test('closing asks before dropping changes, and closes at once without them', async ({
  page,
}) => {
  const data = createWaterDataSet();
  await startWithWaters(page, data);

  await waterBarAction(page, WATERS.bottled, 'Edit');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await dialogsClosed(page);

  await waterBarAction(page, WATERS.bottled, 'Edit');
  await waterField(page, 'Name').fill('Dropped');
  await pressHardwareBack(page);
  const question = page.getByRole('alertdialog');
  await question.getByRole('button', { name: 'No', exact: true }).click();
  await expect(question).toHaveCount(0);
  await expect(waterField(page, 'Name')).toHaveValue('Dropped');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await question.getByRole('button', { name: 'Yes', exact: true }).click();
  await dialogsClosed(page);
  expect(await storedWaters(page)).toEqual(data.WATER);
});

test('duplicating a water opens a copy without its photos, saved as a water of its own', async ({
  page,
  baseURL,
}) => {
  const data = createWaterDataSet();
  const tap = data.WATER.find((water) => water.name === WATERS.tap)!;
  tap.attachments = [
    `${baseURL}/assets/img/water-presets/empirical-water-spring.png`,
  ];
  await startWithWaters(page, data);

  await waterAction(page, WATERS.tap, 'Duplicate');
  await expect(
    page.getByRole('heading', { level: 1, name: 'New water' }),
  ).toBeVisible();
  await expect(waterField(page, 'Name')).toHaveValue(`Copy of ${WATERS.tap}`);
  await expect(page.getByRole('button', { name: /^Photo 1 of/ })).toHaveCount(
    0,
  );
  await page.getByRole('button', { name: 'Save' }).click();
  await dialogsClosed(page);

  const copy = await storedWater(page, `Copy of ${WATERS.tap}`);
  expect(copy).toEqual(
    expect.objectContaining({
      calcium: 40,
      general_hardness: 8.5,
      general_hardness_type: 'DH',
      note: TAP_NOTE,
      attachments: [],
      finished: false,
    }),
  );
  expect(copy?.config.uuid).not.toBe(tap.config.uuid);
  expect(await storedWater(page, WATERS.tap)).toEqual(tap);
});

test('the photo made the cover photo comes first once the water is saved', async ({
  page,
  baseURL,
}) => {
  const data = createWaterDataSet();
  const photos = [
    'water-presets/empirical-water-spring',
    'water-presets/empirical-water-glacial',
  ].map((name) => `${baseURL}/assets/img/${name}.png`);
  data.WATER.find((water) => water.name === WATERS.bottled)!.attachments = [
    ...photos,
  ];
  await startWithWaters(page, data);

  await waterBarAction(page, WATERS.bottled, 'Edit');
  await expect(page.getByRole('group', { name: 'Photos, 2' })).toBeVisible();
  await page
    .getByRole('button', { name: 'Photo 2 of 2, open', exact: true })
    .click();
  await page.getByRole('button', { name: 'Make cover photo' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await dialogsClosed(page);

  expect((await storedWater(page, WATERS.bottled))?.attachments).toEqual([
    photos[1],
    photos[0],
  ]);
});

test('the hardness is taken from calcium and magnesium, only into its own field', async ({
  page,
}) => {
  const data = createWaterDataSet();
  await startWithWaters(page, data);
  const before = data.WATER.find((water) => water.name === WATERS.tap)!;

  await waterBarAction(page, WATERS.tap, 'Edit');
  // Calcium 40 and magnesium 12 mg/l are 8.4 °dH.
  await page
    .getByRole('button', {
      name: 'Calculate from calcium and magnesium, gives 8.4 degrees of German hardness',
    })
    .click();
  await expect(
    waterField(page, 'General hardness, degrees of German hardness'),
  ).toHaveValue('8.4');
  await expect(
    toast(page, 'General hardness 8.4 °dH taken over'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Save' }).click();
  await dialogsClosed(page);

  const after = await storedWater(page, WATERS.tap);
  expect(after).toEqual({
    ...before,
    general_hardness: 8.4,
    config: expect.objectContaining({ uuid: before.config.uuid, rev: 1 }),
  });
});

test('a hardness without a unit is calculated in mg/l and stored with it', async ({
  page,
}) => {
  const data = createWaterDataSet();
  const before = data.WATER.find((water) => water.name === WATERS.tap)!;
  before.general_hardness_type = 'UNKNOWN';
  await startWithWaters(page, data);

  await waterBarAction(page, WATERS.tap, 'Edit');
  // Calcium 40 and magnesium 12 mg/l are 149 mg/l as calcium carbonate.
  await page
    .getByRole('button', {
      name: 'Calculate from calcium and magnesium, gives 149 milligrams per litre',
    })
    .click();
  await expect(
    waterField(page, 'General hardness, milligrams per litre'),
  ).toHaveValue('149');
  await expect(
    toast(page, 'General hardness 149 mg/L taken over'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Save' }).click();
  await dialogsClosed(page);

  expect(await storedWater(page, WATERS.tap)).toEqual({
    ...before,
    general_hardness: 149,
    general_hardness_type: 'MG_L',
    config: expect.objectContaining({ uuid: before.config.uuid, rev: 1 }),
  });
});
