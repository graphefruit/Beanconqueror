import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { dialogsClosed } from '../support/beans';
import {
  brewCard,
  brewCardAction,
  brewCardHead,
  brewFilterButton,
  brewPropertySheet,
  brewSearch,
  createBrewListDataSet,
  openBrewMenu,
  openBrewProperty,
  startWithBrews,
} from '../support/brew-list';

/** The screens of the brew list, for `pnpm e2e:screens` (see playwright.screens.config.ts). */

const shot = (page: Page, name: string) =>
  expect(page).toHaveScreenshot(`${name}.png`);

async function closeDialog(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await dialogsClosed(page);
}

test('brew list and its sheets', async ({ page }) => {
  await startWithBrews(page);
  await shot(page, 'list-current');

  await openBrewMenu(page, 'blend');
  await expect(
    page.getByRole('menuitem', { name: 'Delete', exact: true }),
  ).toBeVisible();
  await shot(page, 'card-menu');
  await closeDialog(page);

  await brewCardAction(page, 'blend', 'Rating');
  await expect(page.getByRole('slider', { name: 'Rating' })).toBeVisible();
  await shot(page, 'rating');
  await closeDialog(page);

  await brewCardAction(page, 'blend', 'Details');
  await expect(page.locator('brew-detail')).toBeVisible();
  await shot(page, 'detail');
  await closeDialog(page);

  await brewCardAction(page, 'blend', 'Delete');
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await shot(page, 'delete-question');
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'No' })
    .click();
  await dialogsClosed(page);

  await brewFilterButton(page).click();
  await expect(page.locator('app-filter-sheet')).toBeVisible();
  await shot(page, 'filter');
  await openBrewProperty(page, 'Bean Type');
  await expect(brewPropertySheet(page, 'Bean Type')).toBeVisible();
  await shot(page, 'filter-property');
  // The beans are a page of the sheet: one Escape closes both.
  await closeDialog(page);

  await brewCardHead(brewCard(page, 'favourite')).click();
  await shot(page, 'card-open');

  await page.getByRole('button', { name: /^Archive, \d+ brews?$/ }).click();
  await shot(page, 'list-archive');
});

test('preparation chooser of a new brew', async ({ page }) => {
  await startWithBrews(page);
  await page
    .getByRole('button', { name: 'New brew' })
    .filter({ visible: true })
    .dispatchEvent('touchstart');
  await page.clock.runFor(600);
  await page
    .getByRole('button', { name: 'New brew' })
    .filter({ visible: true })
    .dispatchEvent('touchend');
  await expect(
    page.getByRole('heading', { name: 'Use last brew as preset' }),
  ).toBeVisible();
  await shot(page, 'choose-preparation');
});

test('brew list filtered and searched', async ({ page }) => {
  await startWithBrews(page);
  await brewSearch(page).fill('nord');
  await expect(page.locator('brew app-active-chips .status')).toHaveText(
    '3 of 8 brews',
  );
  await shot(page, 'list-searched');
});

test('empty brew list', async ({ page }) => {
  await startWithBrews(page, { ...createBrewListDataSet(), BREWS: [] });
  await expect(
    page.locator('brew').getByText('No brews added yet'),
  ).toBeVisible();
  await shot(page, 'list-empty');
});
