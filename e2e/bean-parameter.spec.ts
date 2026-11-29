import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { dialogsClosed, openAddBean, showTab } from './support/beans';
import { startWithSkippedFirstRun } from './support/first-run';
import { openFromProfile } from './support/profile';
import { readStoredValue } from './support/stored-values';
import { mainTabName } from './support/texts';

/**
 * The bean parameters choose which fields the bean form and the bean list
 * show. Each switch is stored at once and stays after a restart.
 */

type Setting = 'bean_manage_parameters' | 'bean_visible_list_view_parameters';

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

function parameter(page: Page, name: string) {
  return page.getByRole('checkbox', { name: new RegExp(`^${name}`) });
}

async function openParameters(page: Page, entry: string): Promise<void> {
  await openFromProfile(page, 'Bean parameters');
  await page.getByRole('button', { name: entry }).click();
  await expect(parameter(page, 'Name')).toBeVisible();
}

test('a parameter switched on in the bean form is stored and shown there', async ({
  page,
}) => {
  await startWithSkippedFirstRun(page);
  await openParameters(page, 'Manage parameters');

  // What a bean needs cannot be switched off.
  for (const name of ['Name', 'Roaster', 'Roast date']) {
    await expect(parameter(page, name)).toBeDisabled();
  }
  await expect(parameter(page, 'Buy date')).not.toBeChecked();
  await parameter(page, 'Buy date').click();
  await expect(parameter(page, 'Buy date')).toBeChecked();
  await expect
    .poll(async () => (await stored(page, 'bean_manage_parameters'))?.buyDate)
    .toBe(true);

  await page.getByRole('tab', { name: mainTabName('Beans') }).click();
  await openAddBean(page);
  await expect(
    page.locator('ion-modal').getByText('Buy date', { exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await dialogsClosed(page);

  await page.reload();
  await openParameters(page, 'Manage parameters');
  await expect(parameter(page, 'Buy date')).toBeChecked();
});

test('the variety parameters of the list show once they are switched on', async ({
  page,
}) => {
  await startWithSkippedFirstRun(page);
  await openParameters(page, 'List view parameters');
  await expect(parameter(page, 'Name')).toBeDisabled();
  await expect(parameter(page, 'Roaster')).toBeEnabled();

  await showTab(page.getByRole('tab', { name: 'Variety information' }));
  await expect(parameter(page, 'Country')).toHaveCount(0);
  await parameter(page, 'Enable variety information').click();
  await parameter(page, 'Country').click();
  await expect
    .poll(async () => stored(page, 'bean_visible_list_view_parameters'))
    .toMatchObject({ bean_information: true, country: true });
  // The form keeps its own choice.
  expect((await stored(page, 'bean_manage_parameters'))?.bean_information).toBe(
    false,
  );
});
