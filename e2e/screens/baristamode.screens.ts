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

test.describe('without the machine', () => {
  // The app logs the failed connection check.
  test.use({
    allowedConsoleErrors: [
      /ERR_CONNECTION_REFUSED|sanremo\.test|deviceConnected/,
    ],
  });

  test('machine screen without the machine', async ({ page }) => {
    await page.route('http://sanremo.test/**', (route) =>
      route.abort('connectionrefused'),
    );
    await startWithShots(page);
    await openBaristaMode(page);
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: 'OK' })
      .click();
    await dialogsClosed(page);
    await expect(page.getByText('Reconnect needed')).toBeVisible();
    // After the alert, the round corners of the chips come out a few pixels differently from run
    // to run on the same build; their names are checked in baristamode.spec.ts.
    await expect(page).toHaveScreenshot('machine-disconnected.png', {
      mask: [page.locator('ion-header ion-chip')],
    });
  });
});

test('shot list and dialogs', async ({ page }) => {
  await startWithShots(page);
  await showBaristaTab(page, 'brews');
  await expect(shotCard(page, TODAY)).toBeVisible();
  await shot(page, 'list');

  await openShotMenu(shotCard(page, LATEST));
  await expect(
    page.getByRole('menuitem', { name: 'Delete', exact: true }),
  ).toBeVisible();
  await shot(page, 'card-menu');
  await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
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
  // The cards of the time window are there before their values; as in baristamode.spec.ts.
  const windowCount = async () => (await statisticValues(page))[6];
  await expect.poll(windowCount).toEqual(['2', 'Total Brews']);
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
  await expect.poll(windowCount).toEqual(['6', 'Total Brews']);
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
