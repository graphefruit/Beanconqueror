import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { dialogsClosed } from './support/beans';
import { answerDiscardQuestion } from './support/discard';
import {
  createMillDataSet,
  millBarAction,
  millField,
  millNames,
  MILLS,
  startWithMills,
  storedMills,
} from './support/mills';
import { toast } from './support/toast';

/**
 * Adding a grinder: the model comes from a search sheet and fills in name, scale,
 * speed and timer; the scale shows a live preview; closing with input asks first.
 */

async function openAddMill(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Add grinder' }).click();
  await expect(page.getByRole('dialog', { name: 'Add grinder' })).toBeVisible();
}

test('a grinder is added with a model from the search sheet', async ({
  page,
}) => {
  const data = createMillDataSet();
  await startWithMills(page, data);

  await openAddMill(page);
  await expect(page.getByRole('checkbox', { name: 'Archived?' })).toHaveCount(
    0,
  );
  // A new grinder has neither speed nor timer until it is told so.
  await expect(
    page.getByRole('switch', { name: 'Adjustable speed' }),
  ).not.toBeChecked();
  await page.getByRole('button', { name: 'Model, Other grinder' }).click();
  // The content of a sheet is slotted into its dialog, so it is found from the page; the form
  // behind it is hidden from screen readers meanwhile.
  const sheet = page.getByRole('dialog', { name: 'Choose model' });
  const search = page.getByRole('searchbox', { name: 'Search model' });
  await expect(search).toBeFocused();
  await search.fill('mahlkonig ek');
  await page.getByRole('radio', { name: /^Mahlkönig EK43/ }).click();
  await expect(sheet).toHaveCount(0);

  await expect(
    page.getByRole('button', { name: 'Model, Mahlkönig EK43' }),
  ).toBeFocused();
  await expect(millField(page, 'Name')).toHaveValue('Mahlkönig EK43');
  await expect(
    page.getByText('Scale, speed and timer were taken from the model.', {
      exact: false,
    }),
  ).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Number' })).toBeChecked();
  await expect(page.getByRole('radio', { name: '0.1' })).toBeChecked();
  await page.getByRole('switch', { name: 'Grind timer' }).click();
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(toast(page, 'Grinder added successfully')).toBeVisible();
  await dialogsClosed(page);
  expect(await millNames(page)).toContain('Mahlkönig EK43');
  const stored = await storedMills(page);
  expect(stored.slice(0, -1)).toEqual(data.MILL);
  const added = stored.at(-1) as unknown as Record<string, unknown>;
  expect(added).toMatchObject({
    name: 'Mahlkönig EK43',
    model: 'mahlkoenig-ek43',
    grind_scale: { kind: 'number', step: 0.1, min: 0, max: 16 },
    has_adjustable_speed: false,
    has_timer: true,
    finished: false,
  });
  expect(added.speed_range).toBeUndefined();
});

test('a grinder that can be connected goes on to that, now or later', async ({
  page,
}) => {
  await startWithMills(page);

  await openAddMill(page);
  await page.getByRole('button', { name: 'Model, Other grinder' }).click();
  await page.getByRole('searchbox', { name: 'Search model' }).fill('motto');
  await page.getByRole('radio', { name: /Motto 80/ }).click();
  await expect(
    page.getByText('Scale, speed, bean feed and timer were taken', {
      exact: false,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('switch', { name: 'Adjustable bean feed' }),
  ).toBeChecked();
  await page.getByRole('button', { name: 'Save' }).click();

  await page.getByRole('button', { name: 'Connect later' }).click();
  await expect(
    toast(page, 'Grinder added. You can connect it there at any time.'),
  ).toBeVisible();
  await dialogsClosed(page);
  await millBarAction(page, 'Bookoo Motto 80', 'Connect');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Connect grinder' }),
  ).toBeVisible();
  const added = (await storedMills(page)).at(-1) as unknown;
  expect(added).toMatchObject({
    model: 'bookoo-motto-80',
    has_adjustable_speed: true,
    has_adjustable_feed: true,
  });
  expect(added).not.toHaveProperty('connectedMillDevice');
});

test('without a matching model the scale is chosen by hand', async ({
  page,
}) => {
  await startWithMills(page);

  await openAddMill(page);
  await millField(page, 'Name').fill('My grinder');
  await page.getByRole('button', { name: 'Model, Other grinder' }).click();
  const sheet = page.getByRole('dialog', { name: 'Choose model' });
  await page.getByRole('searchbox', { name: 'Search model' }).fill('xyz');
  await expect(
    page.getByText('No model for “xyz”.', { exact: false }),
  ).toBeVisible();
  await page.getByRole('radio', { name: /^Other grinder/ }).click();
  await expect(sheet).toHaveCount(0);

  await page.getByRole('radio', { name: 'Clicks' }).click();
  await page.getByRole('button', { name: 'Coarsest 40, increase' }).click();
  // The preview begins in the middle of the new scale and goes on step by step; it is not stored.
  const preview = page.getByRole('group', {
    name: 'Preview while brewing, grind setting',
  });
  await expect(preview.getByText('20 clicks')).toBeAttached();
  await preview.getByRole('button', { name: 'Coarser, to 21 clicks' }).click();
  await expect(
    preview.getByRole('button', { name: 'Coarser, to 22 clicks' }),
  ).toBeFocused();
  await page.getByRole('button', { name: 'Save' }).click();

  await dialogsClosed(page);
  expect((await storedMills(page)).at(-1)).toMatchObject({
    name: 'My grinder',
    grind_scale: { kind: 'clicks', step: 1, min: 0, max: 41, rc: false },
  });
});

test('a grinder without a name is not added, and closing with input asks first', async ({
  page,
}) => {
  const data = createMillDataSet();
  await startWithMills(page, data);

  await openAddMill(page);
  await page.getByRole('switch', { name: 'Adjustable speed' }).click();
  await page.getByRole('button', { name: 'Save' }).click();

  const name = page.getByRole('textbox', {
    name: 'Name',
    exact: true,
    disabled: false,
  });
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  await expect(
    page.locator('app-mill-form').getByText('Please enter a name.'),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await answerDiscardQuestion(page, 'Keep editing');
  await expect(page.getByRole('dialog', { name: 'Add grinder' })).toBeVisible();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await answerDiscardQuestion(page, 'Discard');
  await dialogsClosed(page);
  expect(await storedMills(page)).toEqual(data.MILL);
  expect(await millNames(page)).toEqual([
    MILLS.electric,
    MILLS.hand,
    MILLS.unused,
  ]);
});
