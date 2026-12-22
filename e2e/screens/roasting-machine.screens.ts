import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { BEANS } from '../support/bean-data';
import {
  BEAN_TEST_NOW,
  beanAction,
  dialogsClosed,
  findBean,
  openBeansTab,
} from '../support/beans';
import {
  createRoastingDataSet,
  machineAction,
  machineArchiveRow,
  machineCard,
  machinePickSheet,
  MACHINES,
  openMachineCard,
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

  await openMachineCard(page, MACHINES.aillio);
  await shot(page, 'card-open');

  await machineCard(page, MACHINES.aillio)
    .getByRole('button', { name: `More actions for ${MACHINES.aillio}` })
    .click();
  await expect(
    page.getByRole('menuitem', { name: 'Delete', exact: true }),
  ).toBeVisible();
  await shot(page, 'card-menu');
  await closeDialog(page);

  await machineAction(page, MACHINES.aillio, 'Details');
  await expect(
    page.getByRole('heading', { level: 1, name: MACHINES.aillio }),
  ).toBeVisible();
  await shot(page, 'detail');
  await page
    .getByRole('button', { name: 'Back', exact: true })
    .filter({ visible: true })
    .last()
    .click();

  await page.getByRole('button', { name: 'Add roasting machine' }).click();
  await expect(
    page.getByRole('dialog', { name: 'New roasting machine' }),
  ).toBeVisible();
  await shot(page, 'add');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Please enter a name.')).toBeVisible();
  await shot(page, 'add-without-name');
  await closeDialog(page);

  await machineArchiveRow(page).click();
  await shot(page, 'list-archive');
});

test('empty roasting machine page', async ({ page }) => {
  await startWithRoastingMachines(page, {
    ...createRoastingDataSet(),
    ROASTING_MACHINES: [],
  });
  await expect(page.getByText('No roasting machine added yet.')).toBeVisible();
  await shot(page, 'list-empty');
});

test('roasting machine sheet of the roast mask', async ({ page }) => {
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, createRoastingDataSet());
  await page.goto('/');
  await openBeansTab(page);
  await findBean(page, BEANS.alpha);
  await beanAction(page, BEANS.alpha, 'Edit');
  await page.getByRole('button', { name: /^Edit roast/ }).click();
  await page.getByRole('button', { name: /^Roasting machine/ }).click();
  await expect(machinePickSheet(page)).toBeVisible();
  await shot(page, 'roast-machine-sheet');
});
