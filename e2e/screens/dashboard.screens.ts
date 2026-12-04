import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { dialogsClosed } from '../support/beans';
import {
  createDashboardDataSet,
  dashboardBrews,
  startOnDashboard,
} from '../support/dashboard';

/** The screens of the Home tab, for `pnpm e2e:screens` (see playwright.screens.config.ts). */

const shot = (page: Page, name: string) =>
  expect(page).toHaveScreenshot(`${name}.png`);

test('dashboard and the options of a brew', async ({ page }) => {
  await startOnDashboard(page);
  await expect(dashboardBrews(page)).toHaveCount(10);
  await shot(page, 'dashboard');

  await dashboardBrews(page).last().scrollIntoViewIfNeeded();
  await shot(page, 'dashboard-end');

  await dashboardBrews(page)
    .first()
    .getByRole('button', { name: /^More actions for the brew of / })
    .click();
  await expect(
    page.getByRole('menuitem', { name: 'Favourite', exact: true }),
  ).toBeVisible();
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
  await expect(dashboardBrews(page)).toHaveCount(10);
  await shot(page, 'dashboard-current-only');
});

test('dashboard of a new installation', async ({ page }) => {
  await startOnDashboard(page, {
    ...createDashboardDataSet(),
    BEANS: [],
    BREWS: [],
    MILL: [],
  });
  await expect(page.getByText('No brews added yet')).toBeVisible();
  await shot(page, 'dashboard-empty');
});
