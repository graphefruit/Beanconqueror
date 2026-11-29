import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import {
  connectMachine,
  createShotDataSet,
  openBaristaMode,
  openShotMenu,
  shotCard,
  shotList,
  showBaristaTab,
  startWithShots,
  statisticValues,
} from '../support/baristamode';
import { dialogsClosed } from '../support/beans';

/** The screens of the barista mode, for `pnpm e2e:screens` (see playwright.screens.config.ts). */

const shot = (page: Page, name: string) =>
  expect(page).toHaveScreenshot(`${name}.png`);

const LATEST = '12.03.2026 08:40';
const TODAY = '12.03.2026 08:10';

test('machine screen with the Sanremo YOU', async ({ page }) => {
  await connectMachine(page);
  await startWithShots(page);
  await openBaristaMode(page);
  await expect(
    page.getByRole('button', { name: 'Device connection: Connected' }),
  ).toBeVisible();
  await shot(page, 'machine-connected');
});

test('shot list and dialogs', async ({ page }) => {
  await startWithShots(page);
  await showBaristaTab(page, 'brews');
  await expect(shotCard(page, TODAY)).toBeVisible();
  await shot(page, 'list');

  await openShotMenu(shotCard(page, LATEST));
  await expect(
    page.getByRole('button', { name: 'Delete', exact: true }),
  ).toBeVisible();
  await shot(page, 'card-menu');
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await shot(page, 'delete-question');
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'No' })
    .click();
  await dialogsClosed(page);
});

test('statistics of the day and of all time', async ({ page }) => {
  await startWithShots(page);
  await showBaristaTab(page, 'statistics');
  await expect.poll(async () => (await statisticValues(page)).length).toBe(10);
  await shot(page, 'statistics-daily');
  for (const chart of [
    'Accuracy Breakdown',
    'Brews by Pressure Profile',
    'Average Water vs Liquid Output',
  ]) {
    await page.getByRole('heading', { name: chart }).scrollIntoViewIfNeeded();
    await shot(page, `statistics-daily-${chart.split(' ')[0].toLowerCase()}`);
  }

  await page
    .locator('app-baristamode-statistics ion-segment-button[value="ALL_TIME"]')
    .click();
  await shot(page, 'statistics-all-time');
});

test('barista mode without shots', async ({ page }) => {
  await startWithShots(page, createShotDataSet([]));
  await showBaristaTab(page, 'brews');
  // The dashboard says so as well until the page transition has removed it.
  await expect(shotList(page).getByText('No brews added yet')).toBeVisible();
  await shot(page, 'list-empty');

  await showBaristaTab(page, 'statistics');
  await expect(page.getByText('No brews found')).toBeVisible();
  await shot(page, 'statistics-empty');
});
