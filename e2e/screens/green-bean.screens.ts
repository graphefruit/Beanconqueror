import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { dialogsClosed, showTab } from '../support/beans';
import {
  createRoastingDataSet,
  GREEN_BEANS,
  greenBeanAction,
  greenBeanCard,
  greenBeanSegment,
  openCardMenu,
  startWithGreenBeans,
} from '../support/roasting';

/** The screens of the green beans, for `pnpm e2e:screens` (see playwright.screens.config.ts). */

const shot = (page: Page, name: string) =>
  expect(page).toHaveScreenshot(`${name}.png`);

async function closeDialog(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await dialogsClosed(page);
}

test('green bean page and dialogs', async ({ page }) => {
  await startWithGreenBeans(page);
  // The stars of a card are drawn a moment after the card.
  await expect(
    greenBeanCard(page, GREEN_BEANS.brazil).getByRole('img', {
      name: 'Rating: 4 of 5 stars',
    }),
  ).toBeVisible();
  await shot(page, 'list-current');

  await openCardMenu(
    greenBeanCard(page, GREEN_BEANS.brazil),
    GREEN_BEANS.brazil,
  );
  await expect(
    page.getByRole('menuitem', { name: 'Delete', exact: true }),
  ).toBeVisible();
  await shot(page, 'card-menu');
  await closeDialog(page);

  await greenBeanCard(page, GREEN_BEANS.brazil).locator('ion-card').click();
  const detail = page.locator('app-green-bean-detail');
  await expect(
    page.getByRole('dialog', { name: 'Green bean details' }),
  ).toBeVisible();
  await shot(page, 'detail-general');
  await showTab(detail.getByRole('tab', { name: 'Variety information' }));
  await shot(page, 'detail-varieties');
  await showTab(detail.getByRole('tab', { name: 'Roasts' }));
  await shot(page, 'detail-roasts');
  await closeDialog(page);

  await greenBeanAction(page, GREEN_BEANS.brazil, 'Edit');
  await page.getByRole('button', { name: 'Save' }).click({ trial: true });
  await shot(page, 'edit-general');
  await showTab(page.getByRole('tab', { name: 'Variety information' }));
  await shot(page, 'edit-varieties');
  await closeDialog(page);

  await page.getByRole('button', { name: 'Add green bean' }).click();
  await page.getByRole('button', { name: 'Save' }).click({ trial: true });
  await shot(page, 'add');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(
    page.getByRole('textbox', { name: 'Name', exact: true, disabled: false }),
  ).toHaveAttribute('aria-invalid', 'true');
  await shot(page, 'add-without-name');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await dialogsClosed(page);

  await page.getByRole('button', { name: 'Sort green beans' }).click();
  await page
    .getByRole('button', { name: 'Apply filter' })
    .click({ trial: true });
  await shot(page, 'sort');
  await closeDialog(page);

  await greenBeanAction(page, GREEN_BEANS.brazil, 'Delete');
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await shot(page, 'delete-question');
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'No' })
    .click();
  await dialogsClosed(page);

  await showTab(greenBeanSegment(page, 'Archive'));
  await shot(page, 'list-archive');
});

test('empty green bean page', async ({ page }) => {
  await startWithGreenBeans(page, {
    ...createRoastingDataSet(),
    GREEN_BEANS: [],
  });
  await shot(page, 'list-empty');
});
