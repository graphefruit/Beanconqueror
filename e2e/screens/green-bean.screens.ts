import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { closeBeanPage, dialogsClosed } from '../support/beans';
import {
  createRoastingDataSet,
  GREEN_BEANS,
  greenBeanAction,
  openCardMenu,
  openGreenBeanCard,
  startWithGreenBeans,
} from '../support/roasting';

/** The screens of the green coffee, for `pnpm e2e:screens` (see playwright.screens.config.ts). */

const shot = (page: Page, name: string) =>
  expect(page).toHaveScreenshot(`${name}.png`);

async function closeDialog(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await dialogsClosed(page);
}

test('green coffee list, details and sheets', async ({ page }) => {
  await startWithGreenBeans(page);
  await shot(page, 'list');

  const card = await openGreenBeanCard(page, GREEN_BEANS.brazil);
  await shot(page, 'card-open');
  await openCardMenu(card, GREEN_BEANS.brazil);
  await expect(
    page.getByRole('menuitem', { name: 'Delete', exact: true }),
  ).toBeVisible();
  await shot(page, 'card-menu');
  await closeDialog(page);

  await page
    .getByRole('button', { name: /^Sort and filter/ })
    .filter({ visible: true })
    .click();
  await shot(page, 'sort');
  await closeDialog(page);

  await greenBeanAction(page, GREEN_BEANS.brazil, 'Delete');
  await expect(page.getByRole('dialog')).toBeVisible();
  await shot(page, 'delete-sheet');
  await closeDialog(page);

  await greenBeanAction(page, GREEN_BEANS.brazil, 'Edit');
  await page.getByRole('button', { name: 'Save' }).click({ trial: true });
  await shot(page, 'edit');
  await closeBeanPage(page);
  await dialogsClosed(page);

  await page.getByRole('button', { name: 'Details' }).first().click();
  await expect(page).toHaveURL(/\/home\/profile\/green-beans\/[^/]+$/);
  await shot(page, 'detail');
});

test('empty green coffee list', async ({ page }) => {
  await startWithGreenBeans(page, {
    ...createRoastingDataSet(),
    GREEN_BEANS: [],
  });
  await shot(page, 'list-empty');
});
