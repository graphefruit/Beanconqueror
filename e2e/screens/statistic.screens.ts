import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import {
  chooseRange,
  openRangeSheet,
  openStatisticPage,
  startWithStatistics,
  statisticScreen,
  type StatisticPageName,
  type StatisticRange,
} from '../support/statistics';

/** The screens of the statistics, for `pnpm e2e:screens` (see playwright.screens.config.ts). */

const shot = (page: Page, name: string) =>
  expect(page).toHaveScreenshot(`${name}.png`);

const PAGES: StatisticPageName[] = [
  'General',
  'Brews',
  'Beans',
  'Preparations',
  'Grinders',
];

test('overview and the sheet of the period', async ({ page }) => {
  await startWithStatistics(page);
  await shot(page, 'overview');
  await openRangeSheet(statisticScreen(page, 'overview'));
  await shot(page, 'range-sheet');
});

for (const range of ['All time', 'This month'] as StatisticRange[]) {
  test(`pages in the period ${range}`, async ({ page }) => {
    await startWithStatistics(page);
    if (range !== 'All time') {
      await chooseRange(statisticScreen(page, 'overview'), range);
    }
    const slug = range.toLowerCase().replace(' ', '-');
    for (const name of PAGES) {
      await openStatisticPage(page, name);
      await shot(page, `${name.toLowerCase()}-${slug}-top`);
      await statisticScreen(page, 'page')
        .getByRole('button', { name: new RegExp(`^Customize ${name}`) })
        .scrollIntoViewIfNeeded();
      await shot(page, `${name.toLowerCase()}-${slug}-bottom`);
      await statisticScreen(page, 'page')
        .getByRole('button', { name: 'Back to Statistics' })
        .click();
    }
  });
}

test('the available beans', async ({ page }) => {
  await startWithStatistics(page);
  await openStatisticPage(page, 'Beans');
  await statisticScreen(page, 'page')
    .getByRole('radio', { name: 'Available' })
    .click();
  await shot(page, 'beans-available');
});
