import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { dialogsClosed, showTab } from '../support/beans';
import { chooseInBrewSelect, openAddBrew } from '../support/brew-form';
import {
  createPreparationDataSet,
  createPreparationDataSetWithTools,
  openPreparationDetail,
  openPreparationDetailRow,
  openPreparationFilter,
  openPreparationMenu,
  preparationAction,
  PREPARATIONS,
  showPreparationArchive,
  startAppWith,
  startWithPreparations,
  TOOLS,
} from '../support/preparations';

/** The screens of the preparation area, for `pnpm e2e:screens` (see playwright.screens.config.ts). */

const shot = (page: Page, name: string) =>
  expect(page).toHaveScreenshot(`${name}.png`);

async function closeDialog(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await dialogsClosed(page);
}

test('preparation page and dialogs', async ({ page }) => {
  await startWithPreparations(page);
  await shot(page, 'list-current');

  await openPreparationMenu(page, PREPARATIONS.espresso);
  await expect(
    page.getByRole('menuitem', { name: 'Delete', exact: true }),
  ).toBeVisible();
  await shot(page, 'card-menu');
  await closeDialog(page);

  await openPreparationDetail(page, PREPARATIONS.v60);
  await expect(
    page.getByRole('dialog', { name: 'Preparation details' }),
  ).toBeVisible();
  await shot(page, 'detail');
  await closeDialog(page);

  await preparationAction(page, PREPARATIONS.v60, 'Edit');
  await expect(
    page.getByRole('dialog', { name: 'Edit preparation method' }),
  ).toBeVisible();
  await shot(page, 'edit');
  await page.getByRole('button', { name: `Edit tool: ${TOOLS.paper}` }).click();
  const toolSave = page
    .locator('app-preparation-edit-tool')
    .getByRole('button', { name: 'Save' });
  await toolSave.click({ trial: true });
  await shot(page, 'edit-tool');
  await page.keyboard.press('Escape');
  await expect(toolSave).toHaveCount(0);
  await page.getByRole('button', { name: 'Sort preparation tools' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Sort preparation tools' }),
  ).toBeVisible();
  await shot(page, 'sort-tools');
  await page.getByRole('button', { name: 'Back', exact: true }).last().click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await dialogsClosed(page);

  await page.getByRole('button', { name: 'Add preparation method' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Add preparation method' }),
  ).toBeVisible();
  await shot(page, 'add');
  await page.getByRole('button', { name: 'Add custom method' }).click();
  await page.getByRole('button', { name: 'Save' }).click({ trial: true });
  await shot(page, 'add-type');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(
    page.locator('preparation-add-type').getByText('Please enter a name.'),
  ).toBeVisible();
  await shot(page, 'add-type-without-name');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Back', exact: true }).last().click();
  await dialogsClosed(page);

  await openPreparationFilter(page);
  await shot(page, 'filter');
  await closeDialog(page);

  await preparationAction(page, PREPARATIONS.v60, 'Delete');
  const sheet = page.getByRole('dialog', { name: 'Used in 5 brews' });
  await expect(sheet).toBeVisible();
  await shot(page, 'delete-sheet');
  await sheet.getByRole('button', { name: 'Close' }).click();
  await dialogsClosed(page);

  await preparationAction(page, PREPARATIONS.v60, 'Brews · 5');
  await expect(page.getByRole('dialog', { name: 'Brews' })).toBeVisible();
  await shot(page, 'show-brews');
  await closeDialog(page);

  await showPreparationArchive(page);
  await shot(page, 'list-archive');
});

test('machine wizard', async ({ page }) => {
  await startWithPreparations(page);
  await openPreparationDetailRow(
    page,
    PREPARATIONS.espresso,
    /^Connect machine/,
  );
  await expect(
    page.getByRole('heading', { level: 1, name: 'Connect machine' }),
  ).toBeVisible();
  await shot(page, 'machine-wizard-choose');
  await page.getByRole('button', { name: /^Xenia/ }).click();
  await expect(
    page.getByRole('textbox', { name: 'Address of the machine' }),
  ).toBeVisible();
  await shot(page, 'machine-wizard-address');
});

test('empty preparation page', async ({ page }) => {
  await startWithPreparations(page, {
    ...createPreparationDataSet(),
    PREPARATION: [],
    BREWS: [],
  });
  await shot(page, 'list-empty');
});

test('preparation choosers of the brew form', async ({ page }) => {
  await startAppWith(page, createPreparationDataSetWithTools());
  await openAddBrew(page);
  const select = page.getByRole('button', { name: /^Preparation method, / });
  await expect(async () => {
    if (await select.isVisible()) {
      await select.dispatchEvent('click');
    }
    await expect(page.getByRole('radio').first()).toBeVisible({
      timeout: 3000,
    });
  }).toPass();
  await shot(page, 'brew-form-chooser');
  await page
    .locator('preparation-modal-select')
    .getByRole('button', { name: 'Cancel' })
    .click();
  await expect(page.locator('preparation-modal-select')).toHaveCount(0);

  await chooseInBrewSelect(page, 'Preparation method', PREPARATIONS.v60);
  const tools = page.getByRole('button', { name: /^Preparation tools, / });
  const chooser = page.locator('preparation-tool-modal-select');
  await expect(async () => {
    if ((await page.getByRole('dialog').count()) < 2) {
      await tools.click({ force: true });
    }
    await expect(chooser.getByRole('checkbox').first()).toBeVisible({
      timeout: 5000,
    });
  }).toPass({ timeout: 20_000 });
  await shot(page, 'brew-form-tool-chooser');
});

test('preparation chooser of the brew filter', async ({ page }) => {
  await startAppWith(page);
  await page.getByRole('tab', { name: /^Brews/ }).click();
  await page
    .getByRole('button', { name: 'Filter brews' })
    .filter({ visible: true })
    .click();
  await page.locator('ion-select[appentitypicker="preparation"]').click();
  await expect(
    page.getByRole('dialog', { name: 'Select preparation methods' }),
  ).toBeVisible();
  await shot(page, 'brew-filter-chooser');
});
