import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { dialogsClosed, showTab } from '../support/beans';
import { chooseInBrewSelect, openAddBrew } from '../support/brew-form';
import {
  createPreparationDataSet,
  createPreparationDataSetWithTools,
  openPreparationMenu,
  preparationAction,
  preparationCard,
  PREPARATIONS,
  preparationSegment,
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

  await preparationCard(page, PREPARATIONS.v60).locator('ion-card').click();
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

  await preparationAction(page, PREPARATIONS.espresso, 'Customize parameters');
  await page.getByRole('checkbox', { name: 'Use custom parameters' }).click();
  await expect(
    page.locator('app-preparation-custom-parameters').getByRole('tab'),
  ).toHaveCount(5);
  await shot(page, 'custom-parameters');
  await closeDialog(page);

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

  await page.getByRole('button', { name: /^Sort preparations/ }).click();
  await page.getByRole('button', { name: 'Apply filter' }).click({
    trial: true,
  });
  await shot(page, 'sort');
  await closeDialog(page);

  await preparationAction(page, PREPARATIONS.jebena, 'Delete');
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await shot(page, 'delete-question');
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'No' })
    .click();
  await dialogsClosed(page);

  await preparationAction(page, PREPARATIONS.v60, 'Show brews');
  await expect(page.getByRole('dialog', { name: 'Brews' })).toBeVisible();
  await shot(page, 'show-brews');
  await closeDialog(page);

  await showTab(preparationSegment(page, 'Archive'));
  await shot(page, 'list-archive');
});

test('device connection dialog', async ({ page }) => {
  await startWithPreparations(page);
  await preparationAction(page, PREPARATIONS.espresso, 'Device connection');
  const connection = page.locator('app-preparation-connected-device');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Device connection' }),
  ).toBeVisible();
  await shot(page, 'device-connection');
  await connection.locator('ion-select').first().click();
  await page.getByRole('radio', { name: 'Xenia' }).click();
  await page.getByRole('button', { name: 'Choose' }).click();
  // The connection fills in the address of the machine on its own.
  await expect(connection.getByRole('textbox', { name: 'Url' })).toHaveValue(
    'http://xenia.local',
  );
  await shot(page, 'device-connection-xenia');
  await connection.locator('ion-select').first().click();
  await page.getByRole('radio', { name: 'GaggiMate' }).click();
  await page.getByRole('button', { name: 'Choose' }).click();
  await expect(
    connection.getByRole('switch', { name: /^When saving an imported brew/ }),
  ).toBeVisible();
  await shot(page, 'device-connection-gaggimate');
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
