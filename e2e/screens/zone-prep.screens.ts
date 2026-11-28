import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { BEAN_TEST_NOW } from '../support/beans';
import { openAddBrew } from '../support/brew-form';
import { seedDatabase } from '../support/seed';
import { generateDataSet } from '../support/synthetic-data';

/**
 * The screens with two-knob ranges and selects, whose shared directives change
 * for running without zone.js, for `pnpm e2e:screens` (see
 * playwright.screens.config.ts).
 */

const shot = (page: Page, name: string) =>
  expect(page).toHaveScreenshot(`${name}.png`);

async function start(page: Page): Promise<void> {
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(
    page,
    generateDataSet({
      brews: 20,
      beans: 6,
      seed: 3,
      endDate: new Date('2026-11-01T18:00:00Z'),
    }),
  );
  await page.goto('/');
  await expect(page).toHaveURL(/\/home\/dashboard$/);
}

test('bean filter', async ({ page }) => {
  await start(page);
  await page.getByRole('tab', { name: /^Beans/ }).click();
  await page
    .getByRole('button', { name: 'Filter beans' })
    .filter({ visible: true })
    .click();
  await expect(page.getByRole('slider', { name: /, from$/ })).toHaveCount(2);
  await shot(page, 'bean-filter');
});

test('brew filter', async ({ page }) => {
  await start(page);
  await page.getByRole('tab', { name: /^Brews/ }).click();
  await page
    .getByRole('button', { name: 'Filter brews' })
    .filter({ visible: true })
    .click();
  await expect(page.getByRole('slider', { name: /, from$/ })).toHaveCount(1);
  await shot(page, 'brew-filter');
});

test('brew form', async ({ page }) => {
  await start(page);
  await openAddBrew(page);
  await expect(
    page.getByRole('button', { name: /^Bean Type, / }),
  ).toBeVisible();
  await shot(page, 'brew-form');
});

test('scale tab of the settings', async ({ page }) => {
  await start(page);
  await page.evaluate(() => {
    history.pushState({}, '', '/home/profile/settings');
    dispatchEvent(new PopStateEvent('popstate'));
  });
  const settings = page.locator('settings');
  // Ionic: arrow keys move focus, Enter selects.
  await settings.getByRole('tab', { name: 'General' }).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  const range = settings.locator('ion-range[dualknobs]').first();
  await range.scrollIntoViewIfNeeded();
  await expect(range.getByRole('slider')).toHaveCount(2);
  await shot(page, 'settings-scale');
});
