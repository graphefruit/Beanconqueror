import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { expectNoAxeViolations } from './support/axe';
import {
  backToOverview,
  cardSentences,
  expectPageRows,
  openRangeSheet,
  openStatisticPage,
  openStatistics,
  pageRow,
  rangeChoice,
  rangeRow,
  startWithStatistics,
  statisticCard,
  statisticScreen,
} from './support/statistics';
import { readStoredValue } from './support/stored-values';
import { liveAnnouncer } from './support/toast';

/**
 * The statistics as an overview with five pages (concept V5): the choice of the available beans,
 * which the app keeps, the sheet of the period by keyboard, the table behind a chart and
 * customizing a page. The data set is in `support/statistics.ts`; the clock stands at
 * 15 March 2026.
 */

/** The air between the grip of the open sheet and the text of its title. */
function roomBelowGrip(page: Page): Promise<number | undefined> {
  return page.evaluate(() => {
    const sheet = [...document.querySelectorAll('ion-modal.show-modal')].pop();
    const grip = sheet?.shadowRoot?.querySelector('.modal-handle');
    const title = sheet?.querySelector('[role="heading"][aria-level="1"]');
    if (!grip || !title) {
      return undefined;
    }
    const text = document.createRange();
    text.selectNodeContents(title);
    return (
      text.getBoundingClientRect().top - grip.getBoundingClientRect().bottom
    );
  });
}

interface StoredStatistics {
  statistics: {
    bean_scope?: string;
    cards?: Record<string, { pos: number; on: boolean }>;
  };
}

async function storedStatistics(
  page: Page,
): Promise<StoredStatistics['statistics'] | undefined> {
  return (await readStoredValue<StoredStatistics[]>(page, 'SETTINGS'))?.[0]
    ?.statistics;
}

test('the overview lists five pages with their numbers, each page its cards', async ({
  page,
}) => {
  await startWithStatistics(page);
  const overview = statisticScreen(page, 'overview');

  await expect(rangeRow(overview)).toHaveAccessibleName(
    /All time, since May 2025/,
  );
  await expectPageRows(page, [
    'General 8 key figures',
    'Brews 9 brews',
    'Beans 4 beans',
    'Preparations 2 preparations',
    'Grinders 2 grinders',
  ]);
  await expect(overview.getByRole('tab')).toHaveCount(0);
  await expectNoAxeViolations(page);

  await openStatisticPage(page, 'Preparations');
  const preparations = statisticScreen(page, 'page');
  await expect(preparations.getByRole('heading', { level: 2 })).toHaveText([
    'Preparation use',
    'Preparation usage history',
  ]);
  await expect
    .poll(() => cardSentences(preparations))
    .toEqual([
      '9 brews with 2 preparations, most with V60 (7).',
      '2 preparations, most with V60 in February 2026 (2).',
    ]);
});

test('the available beans replace the period on the page Beans and stay chosen', async ({
  page,
}) => {
  await startWithStatistics(page);
  await openStatisticPage(page, 'Beans');
  const beans = statisticScreen(page, 'page');
  const which = beans.getByRole('radiogroup', { name: 'Which beans' });
  const available = which.getByRole('radio', { name: 'Available' });
  await expect(
    which.getByRole('radio', { name: 'In the period' }),
  ).toHaveAttribute('aria-checked', 'true');
  await expect(rangeRow(beans)).toHaveAccessibleName(/by date added/);

  await available.click();

  await expect(available).toHaveAttribute('aria-checked', 'true');
  await expect(available).toBeFocused();
  await expect(rangeRow(beans)).toHaveCount(0);
  await expect(beans.getByText('3 beans · 0.6 kg')).toBeVisible();
  await expect(beans.getByText('not archived, not frozen')).toBeVisible();
  // Kenya, Colombia and Brazil; the Sumatra is archived.
  await expect
    .poll(() => cardSentences(beans))
    .toEqual([
      '3 available beans from 3 countries.',
      '3 available beans with 2 processing methods, most Washed (2).',
      '3 available beans from 2 roasters, most from Roastery North (2).',
      'Rated in 3 countries, the best with 4 of 5 stars.',
    ]);
  await expect(liveAnnouncer(page)).toHaveText(
    'Available: 3 beans, 0.6 kilograms, not archived, not frozen. The period does not apply here.',
  );
  await expect
    .poll(async () => (await storedStatistics(page))?.bean_scope)
    .toBe('active');

  // Kept when the statistics are opened again, and after a restart.
  await backToOverview(page);
  await expect(pageRow(page, 'Beans')).toHaveAccessibleName(
    'Beans 3 available beans',
  );
  await page.reload();
  await openStatistics(page);
  await expect(pageRow(page, 'Beans')).toHaveAccessibleName(
    'Beans 3 available beans',
  );
});

test('the arrow keys go through the periods without choosing one', async ({
  page,
}) => {
  await startWithStatistics(page);
  await openRangeSheet(statisticScreen(page, 'overview'));
  const periods = rangeChoice(page);
  const allTime = periods.getByRole('radio', { name: /^All time/ });
  await expect(allTime).toHaveAttribute('aria-checked', 'true');
  await expect(allTime).toBeFocused();
  await expect.poll(() => roomBelowGrip(page)).toBeGreaterThanOrEqual(16);
  await expect(periods.getByRole('radio')).toHaveText([
    'All time since May 2025',
    'This month March 2026',
    'Last month February 2026',
    'This year 2026',
    'Custom 01.03. to 15.03.2026',
  ]);

  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');

  const lastMonth = periods.getByRole('radio', { name: /^Last month/ });
  await expect(lastMonth).toBeFocused();
  await expect(lastMonth).toHaveAttribute('aria-checked', 'false');
  await expect(allTime).toHaveAttribute('aria-checked', 'true');
  await expect(periods).toBeVisible();
  await expectNoAxeViolations(page);

  await page.keyboard.press('Enter');
  await expect(periods).toHaveCount(0);
  await expect(
    rangeRow(statisticScreen(page, 'overview')),
  ).toHaveAccessibleName(/Last month, February 2026/);
});

test('a chart opens its values as a table', async ({ page }) => {
  await startWithStatistics(page);
  await openStatisticPage(page, 'Brews');
  const brews = statisticScreen(page, 'page');
  const card = statisticCard(brews, 'Total brews');
  const toggle = card.getByRole('button', { name: 'Total brews as a table' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(card.getByRole('table')).toHaveCount(0);

  await toggle.click();

  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const table = card.getByRole('table', { name: 'Total brews' });
  await expect(table.getByRole('columnheader')).toHaveText(['Month', 'Count']);
  // Every month of all time, those without a brew with 0.
  await expect(table.getByRole('rowheader')).toHaveText([
    'May 2025',
    'June 2025',
    'July 2025',
    'August 2025',
    'September 2025',
    'October 2025',
    'November 2025',
    'December 2025',
    'January 2026',
    'February 2026',
    'March 2026',
  ]);
  await expect(table.getByRole('cell')).toHaveText([
    '1',
    '0',
    '0',
    '0',
    '0',
    '0',
    '1',
    '1',
    '1',
    '2',
    '3',
  ]);

  // All time spans more than 62 days: the brews per day by month.
  const perDay = statisticCard(brews, 'Brews per day');
  await perDay
    .getByRole('button', { name: 'Brews per day as a table' })
    .click();
  await expect(perDay.getByRole('table').getByRole('columnheader')).toHaveText([
    'Month',
    'Count',
    'Mean per day',
  ]);
  // The same months as "Total brews", those without a brew with 0.
  const months = await table.getByRole('rowheader').allTextContents();
  await expect(perDay.getByRole('table').getByRole('rowheader')).toHaveText(
    months,
  );
  await expect(
    perDay.getByRole('table').getByRole('row').nth(2).getByRole('cell').first(),
  ).toHaveText('0');
  await expectNoAxeViolations(page);
});

test('customizing a page switches its cards off and moves them', async ({
  page,
}) => {
  await startWithStatistics(page);
  await openStatisticPage(page, 'Beans');
  const beans = statisticScreen(page, 'page');
  const customize = beans.getByRole('button', { name: /^Customize Beans/ });
  await expect(customize).toHaveAccessibleName(/4 of 4 cards/);
  await customize.click();

  const editor = statisticScreen(page, 'customize');
  await expect(
    editor.getByRole('heading', { level: 1, name: 'Customize Beans' }),
  ).toBeVisible();
  const list = editor.getByRole('list', { name: /^Cards/ });
  await expect(list.getByRole('listitem')).toHaveCount(4);
  await expectNoAxeViolations(page);
  await list
    .getByRole('switch', { name: 'Beans by Processing on the page' })
    .click();
  await expect(editor.getByRole('heading', { name: /^Cards/ })).toHaveText(
    /3 of 4 on the page/,
  );

  // Without dragging: the sheet of the card moves it up.
  await list.getByRole('button', { name: 'Beans by Roaster' }).click();
  const sheet = statisticScreen(page, 'card sheet');
  await expect(sheet.getByText('Position 3 of 4')).toBeVisible();
  await expect(
    sheet.getByRole('heading', { level: 1, name: 'Beans by Roaster' }),
  ).toBeVisible();
  await expect.poll(() => roomBelowGrip(page)).toBeGreaterThanOrEqual(16);
  await expectNoAxeViolations(page);
  const up = sheet.getByRole('button', { name: 'Move Beans by Roaster up' });
  await up.click();
  await expect(sheet.getByText('Position 2 of 4')).toBeVisible();
  await up.click();
  await expect(sheet.getByText('Position 1 of 4')).toBeVisible();
  await sheet.getByRole('button', { name: 'Close' }).click();

  await expect
    .poll(async () => (await storedStatistics(page))?.cards)
    .toEqual({
      'beans.roaster': { pos: 1, on: true },
      'beans.country': { pos: 2, on: true },
      'beans.processing': { pos: 3, on: false },
      'beans.ratingByCountry': { pos: 4, on: true },
    });

  await editor.getByRole('button', { name: 'Back to Beans' }).click();
  await expect(beans.getByRole('heading', { level: 2 })).toHaveText([
    'Beans by Roaster',
    'Beans by Country',
    'Average Bean Rating by Country',
  ]);
  await expect(customize).toHaveAccessibleName(/3 of 4 cards/);
});
