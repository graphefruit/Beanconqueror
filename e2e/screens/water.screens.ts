import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { dialogsClosed } from '../support/beans';
import { openAddBrew } from '../support/brew-form';
import {
  createWaterDataSet,
  openWaterCard,
  openWaterMenu,
  startWithWaters,
  waterAction,
  waterArchiveRow,
  waterBarAction,
  waterDetailPage,
  WATERS,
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

  await openWaterCard(page, WATERS.tap);
  await shot(page, 'card-open');

  await openWaterMenu(page, WATERS.tap);
  await expect(
    page.getByRole('menuitem', { name: 'Delete', exact: true }),
  ).toBeVisible();
  await shot(page, 'card-menu');
  await closeDialog(page);

  await waterBarAction(page, WATERS.tap, 'All details');
  await expect(
    waterDetailPage(page).getByRole('heading', { level: 2, name: WATERS.tap }),
  ).toBeVisible();
  await shot(page, 'detail');
  await page
    .getByRole('button', { name: 'Back', exact: true })
    .filter({ visible: true })
    .last()
    .click();

  await waterBarAction(page, WATERS.tap, 'Edit');
  await expect(page.getByRole('dialog', { name: 'Edit water' })).toBeVisible();
  await shot(page, 'edit');
  await closeDialog(page);

  await page.getByRole('button', { name: 'Add water', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Add water' })).toBeVisible();
  await shot(page, 'add-profiles');
  await page.getByRole('button', { name: /^Custom water ?,/ }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await shot(page, 'add-without-name');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await dialogsClosed(page);

  await waterAction(page, WATERS.bottled, 'Delete');
  await expect(
    page.getByRole('dialog', { name: 'Used in 3 brews' }),
  ).toBeVisible();
  await shot(page, 'delete-sheet');
  await closeDialog(page);

  await waterArchiveRow(page).click();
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
  // After the water page, which sorted the list the legacy chooser shared.
  await startWithWaters(page);
  await page.getByRole('tab', { name: /^Brews/ }).click();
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
