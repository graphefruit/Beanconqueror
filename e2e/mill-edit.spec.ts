import { expect, test } from './fixtures';
import { pressHardwareBack } from './support/back-button';
import { dialogsClosed } from './support/beans';
import {
  createMillDataSet,
  ELECTRIC_NOTE,
  millBarAction,
  millCard,
  millField,
  MILLS,
  startWithMills,
  storedMill,
  storedMills,
} from './support/mills';
import { photoGallery } from './support/overlays';
import { readStoredValue } from './support/stored-values';
import { toast } from './support/toast';

/**
 * Editing a grinder: what "Save" stores, the question before dropping changes, and
 * "Scale changed" when the scale of a grinder with brews changes.
 */

test('saving an edited grinder stores only the changed values', async ({
  page,
}) => {
  const data = createMillDataSet();
  await startWithMills(page, data);
  const before = data.MILL.find((mill) => mill.name === MILLS.electric)!;

  await millBarAction(page, MILLS.electric, 'Edit');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Edit grinder' }),
  ).toBeVisible();
  await expect(millField(page, 'Name')).toHaveValue(MILLS.electric);
  await expect(millField(page, 'Note')).toHaveValue(ELECTRIC_NOTE);
  await expect(
    page.getByRole('switch', { name: 'Adjustable speed' }),
  ).toBeChecked();
  await expect(page.getByRole('switch', { name: 'Grind timer' })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Archived?' })).toHaveCount(
    0,
  );

  await millField(page, 'Name').fill('Electric grinder 2');
  await page.getByRole('switch', { name: 'Grind timer' }).click();
  await millField(page, 'Note').fill('New burrs');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(toast(page, 'Grinder has been edited')).toBeVisible();
  await dialogsClosed(page);
  await expect(millCard(page, 'Electric grinder 2')).toBeVisible();

  const device = await readStoredValue<{ device_id: string }>(page, 'DEVICE');
  expect(await storedMill(page, 'Electric grinder 2')).toEqual({
    ...before,
    name: 'Electric grinder 2',
    note: 'New burrs',
    has_timer: false,
    config: {
      ...before.config,
      rev: 1,
      updated_at: expect.any(Number),
      updated_by: device?.device_id,
    },
  });
  expect(
    (await storedMills(page)).filter(
      (mill) => mill.config.uuid !== before.config.uuid,
    ),
  ).toEqual(data.MILL.filter((mill) => mill !== before));
});

test('a grinder without a name is not saved', async ({ page }) => {
  const data = createMillDataSet();
  await startWithMills(page, data);

  await millBarAction(page, MILLS.hand, 'Edit');
  await millField(page, 'Name').fill('');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(millField(page, 'Name')).toHaveAttribute('aria-invalid', 'true');
  await expect(
    page.getByRole('dialog', { name: 'Edit grinder' }),
  ).toBeVisible();
  expect(await storedMills(page)).toEqual(data.MILL);
});

test('closing asks before dropping changes, and closes at once without them', async ({
  page,
}) => {
  const data = createMillDataSet();
  await startWithMills(page, data);

  await millBarAction(page, MILLS.hand, 'Edit');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await dialogsClosed(page);

  await millBarAction(page, MILLS.hand, 'Edit');
  await millField(page, 'Name').fill('Dropped');
  await pressHardwareBack(page);
  const question = page.getByRole('alertdialog');
  await question.getByRole('button', { name: 'No', exact: true }).click();
  await expect(question).toHaveCount(0);
  await expect(millField(page, 'Name')).toHaveValue('Dropped');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await question.getByRole('button', { name: 'Yes', exact: true }).click();
  await dialogsClosed(page);
  await expect(millCard(page, MILLS.hand)).toBeVisible();
  expect(await storedMills(page)).toEqual(data.MILL);
});

test('changing the scale of a grinder with brews asks whether it was rebuilt', async ({
  page,
}) => {
  const data = createMillDataSet();
  const hand = data.MILL.find((mill) => mill.name === MILLS.hand)!;
  Object.assign(hand, {
    grind_scale: { kind: 'clicks', step: 1, min: 0, max: 40, rc: false },
  });
  await startWithMills(page, data);

  await millBarAction(page, MILLS.hand, 'Edit');
  await page.getByRole('button', { name: 'Coarsest 40, increase' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  // The content of a sheet is slotted into its dialog, so it is found from the page.
  await expect(
    page.getByRole('dialog', { name: 'Scale changed' }),
  ).toBeVisible();
  await expect(
    page.getByText(/^\d+ brews so far used Clicks 0 to 40\./),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Yes, rebuilt', exact: true }),
  ).toHaveAccessibleDescription(
    /^New burrs or axle\. Statistics and suggestions start afresh/,
  );

  // Cancelling saves nothing and leads back to the scale.
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Clicks' })).toBeFocused();
  expect(await storedMills(page)).toEqual(data.MILL);

  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Yes, rebuilt', exact: true }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Name the burrs' }),
  ).toBeVisible();
  await expect(
    page.getByRole('dialog', { name: 'Name the burrs' }),
  ).toHaveCount(1);
  await expect(millField(page, 'Name for the brews so far')).toHaveValue(
    'Original',
  );
  await expect(millField(page, 'Name for the brews so far')).toBeFocused();
  await millField(page, 'New burrs').fill('Red Clix');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(toast(page, 'Grinder has been edited')).toBeVisible();
  await dialogsClosed(page);
  // The new scale is the grinder's, old brews included; burrs only keep
  // statistics and suggestions apart.
  const stored = (await storedMill(page, MILLS.hand)) as unknown as {
    grind_scale: { max: number };
    burrs: Record<string, unknown>[];
  };
  expect(stored.grind_scale.max).toBe(41);
  expect(stored.burrs.map((burr) => burr.name)).toEqual([
    'Original',
    'Red Clix',
  ]);
  expect(stored.burrs.some((burr) => 'grind_scale' in burr)).toBe(false);
});

test('going back to free text asks nothing: the old settings stay as text', async ({
  page,
}) => {
  const data = createMillDataSet();
  const hand = data.MILL.find((mill) => mill.name === MILLS.hand)!;
  Object.assign(hand, {
    grind_scale: { kind: 'clicks', step: 1, min: 0, max: 40, rc: false },
  });
  await startWithMills(page, data);

  await millBarAction(page, MILLS.hand, 'Edit');
  await page.getByRole('radio', { name: 'Free text' }).click();
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(toast(page, 'Grinder has been edited')).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Scale changed' })).toHaveCount(
    0,
  );
  const stored = (await storedMill(page, MILLS.hand)) as unknown as {
    grind_scale?: { kind: string };
    burrs?: unknown[];
  };
  expect(stored.grind_scale?.kind ?? 'text').toBe('text');
  expect(stored.burrs ?? []).toEqual([]);
});

test('the photo made the cover photo comes first once the grinder is saved', async ({
  page,
  baseURL,
}) => {
  const data = createMillDataSet();
  const photos = [
    'water-presets/empirical-water-spring',
    'water-presets/empirical-water-glacial',
  ].map((_name) => `${baseURL}/assets/img/${_name}.png`);
  data.MILL.find((mill) => mill.name === MILLS.electric)!.attachments = [
    ...photos,
  ];
  await startWithMills(page, data);

  await millBarAction(page, MILLS.electric, 'Edit');
  await expect(page.getByRole('group', { name: 'Photos, 2' })).toBeVisible();
  await page
    .getByRole('button', { name: 'Photo 2 of 2, open', exact: true })
    .click();
  // The photo in full is titled after the grinder, its place below it.
  const photo = photoGallery(page, MILLS.electric);
  await expect(photo.getByText('Photo 2 of 2', { exact: true })).toBeVisible();
  await photo.getByRole('button', { name: 'Make cover photo' }).click();
  await expect(
    page.getByRole('button', {
      name: 'Photo 1 of 2, cover photo, open',
      exact: true,
    }),
  ).toBeFocused();
  await page.getByRole('button', { name: 'Save' }).click();
  await dialogsClosed(page);

  expect((await storedMill(page, MILLS.electric))?.attachments).toEqual([
    photos[1],
    photos[0],
  ]);
});
