import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { dialogsClosed, showTab } from '../support/beans';
import {
  brewCardAction,
  brewSegment,
  createBrewListDataSet,
  openBrewMenu,
  startWithBrews,
} from '../support/brew-list';

/** The screens of the brew list, for `pnpm e2e:screens` (see playwright.screens.config.ts). */

const shot = (page: Page, name: string) =>
  expect(page).toHaveScreenshot(`${name}.png`);

async function closeDialog(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await dialogsClosed(page);
}

function toolbarButton(page: Page, name: string) {
  return page.locator('brew').getByRole('button', { name, exact: true });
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

  await toolbarButton(page, 'Filter brews').click();
  await expect(
    page.getByRole('button', { name: 'Apply filter' }),
  ).toBeVisible();
  await shot(page, 'filter');
  await closeDialog(page);

  await toolbarButton(page, 'Sort brews').click();
  await expect(
    page.getByRole('button', { name: 'Apply filter' }),
  ).toBeVisible();
  await shot(page, 'sort');
  await closeDialog(page);

  await toolbarButton(page, 'Collapse brew list items').click();
  await expect(toolbarButton(page, 'Collapse brew list items')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await shot(page, 'list-collapsed');

  await showTab(brewSegment(page, 'Archive'));
  await shot(page, 'list-archive');
});

test('preparation chooser of a new brew', async ({ page }) => {
  await startWithBrews(page);
  await page
    .locator('brew')
    .getByRole('button', { name: 'Use last brew as preset' })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Use last brew as preset' }),
  ).toBeVisible();
  await shot(page, 'choose-preparation');
});

test('brew list filtered and searched', async ({ page }) => {
  await startWithBrews(page);
  await page.getByRole('searchbox', { name: 'Search brews' }).fill('nord');
  await expect(
    page.getByRole('tab', { name: 'Current, 2 of 5 shown' }),
  ).toBeVisible();
  await shot(page, 'list-searched');
});

test('empty brew list', async ({ page }) => {
  await startWithBrews(page, { ...createBrewListDataSet(), BREWS: [] });
  await expect(
    page.locator('brew').getByText('No brews added yet'),
  ).toBeVisible();
  await shot(page, 'list-empty');
});
