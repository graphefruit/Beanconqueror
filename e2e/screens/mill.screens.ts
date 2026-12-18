import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { BEAN_TEST_NOW, dialogsClosed } from '../support/beans';
import { openAddBrew } from '../support/brew-form';
import {
  archiveRow,
  createMillDataSet,
  millAction,
  millBarAction,
  millCardButton,
  millDetailPage,
  MILLS,
  openMillMenu,
  startWithMills,
} from '../support/mills';
import { seedDatabase } from '../support/seed';

/** The screens of the grinder area, for `pnpm e2e:screens` (see playwright.screens.config.ts). */

const shot = (page: Page, name: string) =>
  expect(page).toHaveScreenshot(`${name}.png`);

async function closeDialog(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await dialogsClosed(page);
}

test('grinder page and dialogs', async ({ page }) => {
  await startWithMills(page);
  await shot(page, 'list-current');

  await millCardButton(page, MILLS.electric).click();
  await shot(page, 'card-open');

  await openMillMenu(page, MILLS.electric);
  await expect(
    page.getByRole('menuitem', { name: 'Delete', exact: true }),
  ).toBeVisible();
  await shot(page, 'card-menu');
  await closeDialog(page);

  await millBarAction(page, MILLS.electric, 'Details');
  await expect(
    millDetailPage(page).getByRole('heading', {
      level: 2,
      name: MILLS.electric,
    }),
  ).toBeVisible();
  await shot(page, 'detail');
  // The list stays in the stack below the detail, with its own Back.
  await page
    .getByRole('button', { name: 'Back' })
    .filter({ visible: true })
    .last()
    .click();
  await expect(page.getByRole('button', { name: 'Add grinder' })).toBeVisible();

  await millBarAction(page, MILLS.electric, 'Edit');
  await expect(
    page.getByRole('dialog', { name: 'Edit grinder' }),
  ).toBeVisible();
  await shot(page, 'edit');
  await closeDialog(page);

  await page.getByRole('button', { name: 'Add grinder' }).click();
  await page.getByRole('button', { name: 'Save' }).click({ trial: true });
  await shot(page, 'add');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(
    page.locator('app-mill-form').getByText('Please enter a name.'),
  ).toBeVisible();
  await shot(page, 'add-without-name');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await dialogsClosed(page);

  await millAction(page, MILLS.hand, 'Delete');
  await expect(
    page.getByRole('dialog', { name: 'Used in 5 brews' }),
  ).toBeVisible();
  await shot(page, 'delete-sheet');
  await closeDialog(page);

  await millAction(page, MILLS.hand, 'Show brews, 5');
  await expect(page.getByRole('dialog', { name: 'Brews' })).toBeVisible();
  await shot(page, 'show-brews');
  await closeDialog(page);

  await archiveRow(page).click();
  await shot(page, 'list-archive');
});

test('empty grinder page', async ({ page }) => {
  await startWithMills(page, { ...createMillDataSet(), MILL: [], BREWS: [] });
  await shot(page, 'list-empty');
});

test('grinder chooser of the brew form', async ({ page }) => {
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, createMillDataSet());
  await page.goto('/');
  await openAddBrew(page);
  const select = page.getByRole('button', { name: /^Grinder, / });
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
