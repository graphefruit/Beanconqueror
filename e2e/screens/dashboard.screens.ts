import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { dialogsClosed } from '../support/beans';
import { openCardSheet } from '../support/brew-list';
import {
  createDashboardDataSet,
  dashboardBrews,
  homeEmptyState,
  homeFigures,
  startOnDashboard,
} from '../support/dashboard';

/** The screens of the Home tab, for `pnpm e2e:screens` (see playwright.screens.config.ts). */

const shot = (page: Page, name: string) =>
  expect(page).toHaveScreenshot(`${name}.png`);

test('dashboard and the options of a brew', async ({ page }) => {
  await startOnDashboard(page);
  await expect(dashboardBrews(page)).toHaveCount(3);
  await shot(page, 'dashboard');

  await homeFigures(page).scrollIntoViewIfNeeded();
  await shot(page, 'dashboard-end');

  await openCardSheet(dashboardBrews(page).first());
  await shot(page, 'brew-menu');
  await page.keyboard.press('Escape');
  await dialogsClosed(page);
});

test('dashboard without archived brews and without freezing', async ({
  page,
}) => {
  await startOnDashboard(
    page,
    createDashboardDataSet({
      show_archived_brews_on_dashboard: false,
      freeze_coffee_beans: false,
    }),
  );
  await expect(dashboardBrews(page)).toHaveCount(3);
  await shot(page, 'dashboard-current-only');
});

test('dashboard of a new installation', async ({ page }) => {
  await startOnDashboard(page, {
    ...createDashboardDataSet(),
    BEANS: [],
    BREWS: [],
    MILL: [],
  });
  await expect(
    homeEmptyState(page).getByRole('heading', { name: 'No brew yet.' }),
  ).toBeVisible();
  await shot(page, 'dashboard-empty');
});
