import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { BEANS } from '../support/bean-data';
import {
  BEAN_TEST_NOW,
  beanAction,
  dialogsClosed,
  findBean,
  openBeansTab,
  showTab,
} from '../support/beans';
import {
  createRoastingDataSet,
  machineAction,
  machineCard,
  MACHINES,
  machineSegment,
  openCardMenu,
  startWithRoastingMachines,
} from '../support/roasting';
import { seedDatabase } from '../support/seed';

/** The screens of the roasting machines, for `pnpm e2e:screens` (see playwright.screens.config.ts). */

const shot = (page: Page, name: string) =>
  expect(page).toHaveScreenshot(`${name}.png`);

async function closeDialog(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await dialogsClosed(page);
}

test('roasting machine page and dialogs', async ({ page }) => {
  await startWithRoastingMachines(page);
  await shot(page, 'list-current');

  await openCardMenu(machineCard(page, MACHINES.aillio), MACHINES.aillio);
  await expect(
    page.getByRole('menuitem', { name: 'Delete', exact: true }),
  ).toBeVisible();
  await shot(page, 'card-menu');
  await closeDialog(page);

  await machineCard(page, MACHINES.gene).locator('ion-card').click();
  await expect(
    page.getByRole('dialog', { name: 'Roaster details' }),
  ).toBeVisible();
  await shot(page, 'detail');
  await closeDialog(page);

  await machineAction(page, MACHINES.gene, 'Edit');
  await expect(page.getByRole('dialog', { name: 'Edit' })).toBeVisible();
  await shot(page, 'edit');
  await closeDialog(page);

  await page.getByRole('button', { name: 'Add roasting machine' }).click();
  await page.getByRole('button', { name: 'Save' }).click({ trial: true });
  await shot(page, 'add');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(
    page.locator('app-roasting-machine-add').getByText('Please enter a name.'),
  ).toBeVisible();
  await shot(page, 'add-without-name');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await dialogsClosed(page);

  await machineAction(page, MACHINES.aillio, 'Delete');
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await shot(page, 'delete-question');
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'No' })
    .click();
  await dialogsClosed(page);

  await showTab(machineSegment(page, 'Archive'));
  await shot(page, 'list-archive');
});

test('empty roasting machine page', async ({ page }) => {
  await startWithRoastingMachines(page, {
    ...createRoastingDataSet(),
    ROASTING_MACHINES: [],
  });
  await shot(page, 'list-empty');
});

test('roasting machine chooser of the bean form', async ({ page }) => {
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, createRoastingDataSet());
  await page.goto('/');
  await openBeansTab(page);
  await findBean(page, BEANS.alpha);
  await beanAction(page, BEANS.alpha, 'Edit');
  await page.getByRole('button', { name: 'Save' }).click({ trial: true });
  await showTab(page.getByRole('tab', { name: 'Roast information' }));
  await shot(page, 'bean-form-roast-tab');

  const select = page.getByRole('button', { name: /^Roasting machine/ });
  await expect(async () => {
    if (await select.isVisible()) {
      await select.dispatchEvent('click');
    }
    await expect(page.getByRole('radio').first()).toBeVisible({
      timeout: 3000,
    });
  }).toPass();
  await shot(page, 'bean-form-chooser');
});
