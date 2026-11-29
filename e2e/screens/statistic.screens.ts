import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import {
  chooseStatistic,
  startWithStatistics,
  statisticCharts,
  statisticPage,
  type StatisticRange,
  type StatisticTab,
} from '../support/statistics';

/** The screens of the statistics page, for `pnpm e2e:screens` (see playwright.screens.config.ts). */

const shot = (page: Page, name: string) =>
  expect(page).toHaveScreenshot(`${name}.png`);

/** The open tab, from the top and scrolled to its last chart, once every chart is drawn. */
async function shotCharts(page: Page, name: string): Promise<void> {
  const charts = statisticCharts(page);
  await expect(charts.first()).toBeVisible();
  for (const chart of await charts.all()) {
    await expect(chart).toHaveAttribute('role', 'img');
  }
  await shot(page, `${name}-top`);
  await charts.last().scrollIntoViewIfNeeded();
  await shot(page, `${name}-bottom`);
}

const RANGES: StatisticRange[] = [
  'ALL',
  'THIS_MONTH',
  'LAST_MONTH',
  'THIS_YEAR',
  'CUSTOM',
];
const CHART_TABS: StatisticTab[] = [
  'BREWS',
  'BEANS',
  'PREPARATIONS',
  'GRINDERS',
];

test('general tab in every period', async ({ page }) => {
  await startWithStatistics(page);
  for (const range of RANGES) {
    await chooseStatistic(page, range);
    await shot(page, `general-${range.toLowerCase()}`);
  }
  await statisticPage(page)
    .getByRole('button', { name: /^From / })
    .click();
  await expect(
    page.locator('ion-datetime').filter({ visible: true }),
  ).toBeVisible();
  await shot(page, 'custom-calendar');
});

for (const range of ['ALL', 'THIS_MONTH'] as const) {
  test(`chart tabs in the period ${range}`, async ({ page }) => {
    await startWithStatistics(page);
    if (range !== 'ALL') {
      await chooseStatistic(page, range);
    }
    for (const tab of CHART_TABS) {
      await chooseStatistic(page, tab);
      await shotCharts(page, `${tab.toLowerCase()}-${range.toLowerCase()}`);
    }
  });
}
