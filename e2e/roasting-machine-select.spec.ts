import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { BEANS } from './support/bean-data';
import {
  BEAN_TEST_NOW,
  beanAction,
  closeBeanPage,
  dialogsClosed,
  findBean,
  openBeansTab,
} from './support/beans';
import {
  createRoastingDataSet,
  machineDialog,
  machinePickSheet,
  MACHINES,
  roastMask,
  storedMachine,
  storedRoastedBeans,
  type RoastingDataSet,
} from './support/roasting';
import { seedDatabase } from './support/seed';
import { toast } from './support/toast';

/**
 * Choosing the roasting machine of a roast: the sheet behind the row "Roasting machine" of the
 * roast mask, with a search and "New roasting machine …", opened with "Edit roast" on the bean
 * page of a bean roasted from a green bean.
 */

const machineRow = (page: Page) =>
  page.getByRole('button', { name: /^Roasting machine/ });

async function openRoast(
  page: Page,
  data: RoastingDataSet,
  name: string,
): Promise<void> {
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, data);
  await page.goto('/');
  await openBeansTab(page);
  await findBean(page, name);
  await beanAction(page, name, 'Edit');
  // A trial click waits until the dialog has finished sliding in.
  await page.getByRole('button', { name: 'Save' }).click({ trial: true });
  await page.getByRole('button', { name: /^Edit roast/ }).click();
  await expect(machineRow(page)).toBeVisible();
}

/** Opens the sheet; a tap during the slide of the mask can get lost, so it is repeated. */
async function openSheet(page: Page): Promise<void> {
  await expect(async () => {
    if (await machineRow(page).isVisible()) {
      await machineRow(page).dispatchEvent('click');
    }
    await expect(machinePickSheet(page)).toBeVisible({ timeout: 3000 });
  }).toPass();
}

/** Saves the roast, then leaves the bean page unchanged. */
async function saveRoast(page: Page): Promise<void> {
  await roastMask(page)
    .getByRole('button', { name: 'Save', exact: true })
    .click();
  await expect(page.getByRole('button', { name: /^Edit roast/ })).toBeVisible();
  await closeBeanPage(page);
  await dialogsClosed(page);
}

test('the sheet puts the machine of this green bean on top and finds archived ones by the search', async ({
  page,
}) => {
  await openRoast(page, createRoastingDataSet(), BEANS.alpha);
  await openSheet(page);
  const sheet = machinePickSheet(page);

  await expect(
    sheet.getByRole('group', { name: 'Last with this green coffee' }),
  ).toBeVisible();
  const radios = sheet.getByRole('radio');
  await expect(radios).toHaveCount(4);
  await expect(radios.nth(0)).toHaveAccessibleName(
    /^Aillio Bullet, 2 roasts, last roasted on /,
  );
  await expect(radios.nth(0)).toHaveAttribute('aria-checked', 'true');
  await expect(radios.nth(1)).toHaveAccessibleName(
    `${MACHINES.gene}, 0 roasts`,
  );
  await expect(radios.nth(3)).toHaveAccessibleName('No roasting machine');
  // The arrow keys only move the focus; nothing is chosen yet.
  await radios.nth(0).focus();
  await page.keyboard.press('ArrowDown');
  await expect(radios.nth(1)).toBeFocused();
  await expect(sheet).toBeVisible();

  await sheet
    .getByRole('searchbox', { name: 'Search roasting machines' })
    .fill('behm');
  await expect(sheet.getByRole('radio')).toHaveCount(1);
  await sheet.getByRole('radio', { name: /^Behmor, archived/ }).click();
  await expect(sheet).toHaveCount(0);
  await expect(machineRow(page)).toContainText(MACHINES.behmor);
});

test('"New roasting machine" adds one named as searched and chooses it for the roast', async ({
  page,
}) => {
  await openRoast(page, createRoastingDataSet(), BEANS.alpha);
  await openSheet(page);
  const sheet = machinePickSheet(page);

  await sheet
    .getByRole('searchbox', { name: 'Search roasting machines' })
    .fill('Hottop KN-8828B');
  await expect(sheet.getByText('No roasting machine matches')).toBeVisible();
  await sheet.getByRole('button', { name: 'New roasting machine' }).click();
  const form = machineDialog(page, 'New roasting machine');
  await expect(form.getByRole('textbox', { name: /^Name/ })).toHaveValue(
    'Hottop KN-8828B',
  );
  await form.getByRole('button', { name: 'Save', exact: true }).click();
  // The form and the sheet close; the mask shows the new machine.
  await expect(form).toHaveCount(0);
  await expect(machinePickSheet(page)).toHaveCount(0);

  await expect(
    toast(page, '“Hottop KN-8828B” added and chosen for this roast.'),
  ).toBeVisible();
  await expect(machineRow(page)).toContainText('Hottop KN-8828B');
  await saveRoast(page);

  const added = await storedMachine(page, 'Hottop KN-8828B');
  const [bean] = await storedRoastedBeans(page, BEANS.alpha);
  expect(bean.bean_roast_information.roaster_machine).toBe(added?.config.uuid);
});
