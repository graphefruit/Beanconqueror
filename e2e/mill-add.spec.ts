import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { dialogsClosed } from './support/beans';
import {
  createMillDataSet,
  millField,
  millNames,
  MILLS,
  startWithMills,
  storedMills,
} from './support/mills';
import { readStoredValue } from './support/stored-values';
import { toast } from './support/toast';

/**
 * Characterization of adding a grinder as it works today: the sheet asks for a name and the two
 * abilities of the grinder; notes and photos come only with editing.
 */

async function openAddMill(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Add grinder' }).click();
  // A trial click waits until the sheet has finished sliding in.
  await page.getByRole('button', { name: 'Save' }).click({ trial: true });
}

test('a grinder is added with its name and abilities', async ({ page }) => {
  const data = createMillDataSet();
  await startWithMills(page, data);

  await openAddMill(page);
  // Known gap: the sheet has neither a title nor a name.
  await expect(page.getByRole('dialog')).toHaveAccessibleName('');
  await expect(page.getByRole('checkbox', { name: 'Archived?' })).toHaveCount(
    0,
  );
  await expect(page.getByRole('button', { name: 'Add Photo' })).toHaveCount(0);
  await millField(page, 'Name*').fill('Kinu M47');
  await page.getByRole('checkbox', { name: 'Has timer' }).click();
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(toast(page, 'Grinder added successfully')).toBeVisible();
  await dialogsClosed(page);
  expect(await millNames(page)).toEqual([
    MILLS.electric,
    MILLS.hand,
    'Kinu M47',
    MILLS.unused,
  ]);

  const device = await readStoredValue<{ device_id: string }>(page, 'DEVICE');
  const stored = await storedMills(page);
  expect(stored.slice(0, -1)).toEqual(data.MILL);
  expect(stored.at(-1)).toEqual({
    name: 'Kinu M47',
    note: '',
    finished: false,
    attachments: [],
    has_adjustable_speed: false,
    has_timer: true,
    events: [],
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

test('a grinder without a name is not added', async ({ page }) => {
  const data = createMillDataSet();
  await startWithMills(page, data);

  await openAddMill(page);
  await page.getByRole('checkbox', { name: 'Has adjustable speed' }).click();
  await page.getByRole('button', { name: 'Save' }).click();

  const name = page.getByRole('textbox', { name: 'Name*', disabled: false });
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  await expect(
    page.locator('mill-add').getByText('Please enter a name.'),
  ).toBeVisible();
  await expect(page.getByRole('dialog')).toBeVisible();

  await page.getByRole('button', { name: 'Cancel' }).click();
  await dialogsClosed(page);
  expect(await storedMills(page)).toEqual(data.MILL);
  expect(await millNames(page)).toEqual([
    MILLS.electric,
    MILLS.hand,
    MILLS.unused,
  ]);
});
