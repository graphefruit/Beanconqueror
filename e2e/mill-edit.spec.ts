import { expect, test } from './fixtures';
import { pressHardwareBack } from './support/back-button';
import { dialogsClosed, showTab } from './support/beans';
import {
  createMillDataSet,
  ELECTRIC_NOTE,
  millAction,
  millCard,
  millField,
  millNames,
  MILLS,
  millSegment,
  startWithMills,
  storedMill,
  storedMills,
} from './support/mills';
import { readStoredValue } from './support/stored-values';
import { toast } from './support/toast';

/**
 * Characterization of editing a grinder as it works today: what "Save" stores, archiving from the
 * dialog, and that leaving the dialog drops the changes without a question.
 */

test('saving an edited grinder stores only the changed values', async ({
  page,
}) => {
  const data = createMillDataSet();
  await startWithMills(page, data);
  const before = data.MILL.find((mill) => mill.name === MILLS.electric)!;

  await millAction(page, MILLS.electric, 'Edit');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Edit grinder' }),
  ).toBeVisible();
  await expect(millField(page, 'Name*')).toHaveValue(MILLS.electric);
  await expect(millField(page, 'Notes')).toHaveValue(ELECTRIC_NOTE);
  await expect(
    page.getByRole('checkbox', { name: 'Has adjustable speed' }),
  ).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Has timer' })).toBeChecked();
  await expect(
    page.getByRole('checkbox', { name: 'Archived?' }),
  ).not.toBeChecked();

  await millField(page, 'Name*').fill('Electric grinder 2');
  await page.getByRole('checkbox', { name: 'Has timer' }).click();
  await millField(page, 'Notes').fill('New burrs');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(toast(page, 'Grinder has been edited')).toBeVisible();
  await dialogsClosed(page);
  await expect(millCard(page, 'Electric grinder 2')).toBeVisible();
  await expect(millCard(page, MILLS.electric)).toHaveCount(0);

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
  // No other grinder was written.
  expect(
    (await storedMills(page)).filter(
      (mill) => mill.config.uuid !== before.config.uuid,
    ),
  ).toEqual(data.MILL.filter((mill) => mill !== before));
});

test('a grinder without a name is not saved', async ({ page }) => {
  const data = createMillDataSet();
  await startWithMills(page, data);

  await millAction(page, MILLS.hand, 'Edit');
  await millField(page, 'Name*').fill('');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(millField(page, 'Name*')).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  await expect(
    page.getByRole('dialog', { name: 'Edit grinder' }),
  ).toBeVisible();
  expect(await storedMills(page)).toEqual(data.MILL);
});

test('cancelling, the back key and the back button drop the changes without a question', async ({
  page,
}) => {
  const data = createMillDataSet();
  await startWithMills(page, data);
  const leave = [
    () => page.getByRole('button', { name: 'Cancel' }).click(),
    () => pressHardwareBack(page),
    () => page.getByRole('button', { name: 'Back', exact: true }).click(),
  ];

  for (const way of leave) {
    await millAction(page, MILLS.hand, 'Edit');
    await millField(page, 'Name*').fill('Dropped');
    await way();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await dialogsClosed(page);
    await expect(millCard(page, MILLS.hand)).toBeVisible();
    await expect(millCard(page, 'Dropped')).toHaveCount(0);
  }
  expect(await storedMills(page)).toEqual(data.MILL);
});

test('ticking "Archived?" in the dialog moves the grinder to the archive', async ({
  page,
}) => {
  await startWithMills(page);

  await millAction(page, MILLS.unused, 'Edit');
  await page.getByRole('checkbox', { name: 'Archived?' }).click();
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(toast(page, 'Grinder has been edited')).toBeVisible();
  await dialogsClosed(page);
  expect(await millNames(page)).toEqual([MILLS.electric, MILLS.hand]);
  expect((await storedMill(page, MILLS.unused))?.finished).toBe(true);
  await showTab(millSegment(page, 'Archive'));
  expect(await millNames(page)).toEqual([MILLS.unused, MILLS.archived]);

  // Taken back the same way.
  await millAction(page, MILLS.unused, 'Edit');
  await page.getByRole('checkbox', { name: 'Archived?' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await dialogsClosed(page);
  expect(await millNames(page)).toEqual([MILLS.archived]);
  expect((await storedMill(page, MILLS.unused))?.finished).toBe(false);
});

test('a long press on a card opens the grinder for editing', async ({
  page,
}) => {
  await startWithMills(page);

  // The edit dialog opens while the finger is still down and hides the card
  // from locators, so the touch ends on the element found before.
  const card = await millCard(page, MILLS.hand)
    .locator('ion-card')
    .elementHandle();
  await card!.dispatchEvent('touchstart');
  await page.clock.runFor(600);
  await card!.dispatchEvent('touchend');

  await expect(
    page.getByRole('dialog', { name: 'Edit grinder' }),
  ).toBeVisible();
  await expect(millField(page, 'Name*')).toHaveValue(MILLS.hand);
});
