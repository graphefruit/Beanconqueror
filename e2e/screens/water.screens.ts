import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { BEAN_TEST_NOW, dialogsClosed, showTab } from '../support/beans';
import { openAddBrew } from '../support/brew-form';
import { seedDatabase } from '../support/seed';
import {
  createWaterDataSet,
  openWaterMenu,
  startWithWaters,
  waterAction,
  waterCard,
  WATERS,
  waterSegment,
} from '../support/waters';

/** The screens of the water area, for `pnpm e2e:screens` (see playwright.screens.config.ts). */

const shot = (page: Page, name: string) =>
  expect(page).toHaveScreenshot(`${name}.png`);

async function closeDialog(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await dialogsClosed(page);
}

test('water page and dialogs', async ({ page }) => {
  await startWithWaters(page);
  await shot(page, 'list-current');

  await openWaterMenu(page, WATERS.tap);
  await expect(
    page.getByRole('button', { name: 'Delete', exact: true }),
  ).toBeVisible();
  await shot(page, 'card-menu');
  await closeDialog(page);

  await waterCard(page, WATERS.tap).locator('ion-card').click();
  await expect(page.getByRole('dialog', { name: 'Details' })).toBeVisible();
  await shot(page, 'detail');
  await closeDialog(page);

  await waterAction(page, WATERS.tap, 'Edit');
  await expect(page.getByRole('dialog', { name: 'Edit' })).toBeVisible();
  await shot(page, 'edit');
  await closeDialog(page);

  await page.getByRole('button', { name: 'Add water recipe' }).click();
  await expect(page.getByRole('dialog', { name: 'Add water' })).toBeVisible();
  await shot(page, 'add');
  await page
    .locator('app-water-add ion-card')
    .filter({ hasText: 'Custom water' })
    .click();
  await page.getByRole('button', { name: 'Save' }).click({ trial: true });
  await shot(page, 'add-type');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(
    page.locator('water-add-type').getByText('Please enter a name.'),
  ).toBeVisible();
  await shot(page, 'add-type-without-name');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('water-add-type')).toHaveCount(0);
  await page.getByRole('button', { name: 'Back' }).click();
  await dialogsClosed(page);

  await waterAction(page, WATERS.bottled, 'Delete');
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await shot(page, 'delete-question');
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'No' })
    .click();
  await dialogsClosed(page);

  await waterAction(page, WATERS.bottled, 'Show brews');
  await expect(page.getByRole('dialog', { name: 'Brews' })).toBeVisible();
  await shot(page, 'show-brews');
  await closeDialog(page);

  await showTab(waterSegment(page, 'Archive'));
  await shot(page, 'list-archive');
});

test('empty water page', async ({ page }) => {
  await startWithWaters(page, {
    ...createWaterDataSet(),
    WATER: [],
    BREWS: [],
  });
  await shot(page, 'list-empty');
});

test('water chooser of the brew form', async ({ page }) => {
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, createWaterDataSet());
  await page.goto('/');
  await openAddBrew(page);
  const select = page.getByRole('button', { name: /^Water, / });
  await expect(async () => {
    if (await select.isVisible()) {
      await select.dispatchEvent('click');
    }
    await expect(page.getByRole('radio').first()).toBeVisible({
      timeout: 3000,
    });
  }).toPass();
  await shot(page, 'brew-form-chooser');
});
