import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { closeBeanPage, dialogsClosed, openAddBean } from './support/beans';
import { startWithSkippedFirstRun } from './support/first-run';
import { openFromProfile } from './support/profile';
import { readStoredValue } from './support/stored-values';
import { mainTabName } from './support/texts';

/**
 * Profile › Fields › Beans › In the form chooses the fields of the bean
 * form. Each switch is stored at once and stays after a restart. The values
 * of the bean card have their own page (bean-card-levels.spec.ts).
 */

type Setting = 'bean_manage_parameters';

async function stored(
  page: Page,
  setting: Setting,
): Promise<Record<string, boolean> | undefined> {
  const [settings] =
    (await readStoredValue<Record<Setting, Record<string, boolean>>[]>(
      page,
      'SETTINGS',
    )) ?? [];
  return settings?.[setting];
}

function field(page: Page, name: string) {
  return page.getByRole('switch', { name: new RegExp(`^${name}`) });
}

async function openBeanFields(page: Page): Promise<void> {
  await openFromProfile(page, 'Bean fields');
  // The way from the beans opens the page at their fields.
  await expect(page).toHaveURL(/\/home\/profile\/fields\?focus=fields\.beans$/);
  await page.getByRole('button', { name: /^In the form/ }).click();
  await expect(page.getByRole('switch').first()).toBeVisible();
}

/** Opens the fields off, collapsed below those on. */
async function showFieldsOff(page: Page): Promise<void> {
  const collapsed = page.getByRole('button', { name: /^Not in the form/ });
  await collapsed.click();
  await expect(collapsed).toHaveAttribute('aria-expanded', 'true');
}

test('a field switched on in the bean form is stored and shown there', async ({
  page,
}) => {
  await startWithSkippedFirstRun(page);
  await openBeanFields(page);

  // What a bean needs is always in the form: no switch.
  for (const name of ['Name', 'Roaster', 'Roast date']) {
    await expect(field(page, name)).toHaveCount(0);
  }
  await expect(page.getByText('always', { exact: true })).toHaveCount(4);
  await expect(field(page, 'Buy date')).toHaveCount(0);
  await showFieldsOff(page);
  await expect(field(page, 'Bag open date')).toHaveCount(1);
  await page.getByRole('searchbox').fill('xyz');
  await expect(
    page.getByRole('status').filter({ hasText: 'No field found for “xyz”.' }),
  ).toBeVisible();
  await page.getByRole('searchbox').fill('buy');
  await expect(field(page, 'Bag open date')).toHaveCount(0);
  await field(page, 'Buy date').click();
  await expect(field(page, 'Buy date')).toBeChecked();
  await expect
    .poll(async () => (await stored(page, 'bean_manage_parameters'))?.buyDate)
    .toBe(true);

  await page.getByRole('tab', { name: mainTabName('Beans') }).click();
  await openAddBean(page);
  // Switched on, the buy date stands in the card of the bag, not in "More fields".
  await expect(page.getByRole('group', { name: 'Buy date' })).toBeVisible();
  await closeBeanPage(page);
  await dialogsClosed(page);

  await page.reload();
  await openBeanFields(page);
  await expect(field(page, 'Buy date')).toBeChecked();
});
