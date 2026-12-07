import { expect, test } from './fixtures';
import {
  backToOverview,
  cardSentences,
  chooseRange,
  expectPageRows,
  generalNumbers,
  openStatisticPage,
  openStatistics,
  pageRow,
  rangeRow,
  startWithStatistics,
  statisticScreen,
  type StatisticRange,
} from './support/statistics';

/**
 * The statistics by period: the numbers of the page General and the sentence of every chart, which
 * is its text alternative. The data set is in `support/statistics.ts`; the clock stands at
 * 15 March 2026.
 *
 * Grinders and preparation methods count as the pages Grinders and Preparations chart them: those
 * used in the period. Photos still count by the day an entry was added, beans by their date field
 * (the day they were added by default).
 */

interface Expected {
  overview: string[];
  general: string[];
  brews: string[];
  beans: string[];
}

const EXPECTED: Partial<Record<StatisticRange, Expected>> = {
  'All time': {
    overview: [
      'General 8 key figures',
      'Brews 9 brews',
      'Beans 4 beans',
      'Preparations 2 preparations',
      'Grinders 2 grinders',
    ],
    general: [
      'Grinders 2',
      'Preparations 2',
      'Total beans ground 0.15 kilograms',
      'Money spent on beans 56.5 €',
      'Total number of brews 9',
      'Consumed quantity 2.35 litres',
      'Brew time 0 hours 25 minutes',
      'Photos taken 2',
    ],
    brews: [
      '9 brews in 6 months, most in March 2026 (3); last in March 2026 3.',
      '9 brews on 8 days, most on 10.03.2026 (2); last on 10.03.2026 2.',
      '2.35 litres in 6 months, most in March 2026 (0.7); last in March 2026 0.7.',
    ],
    beans: [
      '4 beans from 4 countries, most from Indonesia (1).',
      '4 beans in 3 processings, most Washed (2).',
      '4 beans from 2 roasters, most from Roastery South (2).',
      'Rated in 4 countries, best Indonesia with 5 of 5 stars.',
    ],
  },
  'This month': {
    overview: [
      'General 8 key figures',
      'Brews 3 brews',
      'Beans 1 bean',
      'Preparations 2 preparations',
      'Grinders 2 grinders',
    ],
    general: [
      'Grinders 2',
      'Preparations 2',
      'Total beans ground 0.05 kilograms',
      'Money spent on beans 9.5 €',
      'Total number of brews 3',
      'Consumed quantity 0.7 litres',
      'Brew time 0 hours 7 minutes',
      'Photos taken 1',
    ],
    brews: [
      '3 brews, all in March 2026.',
      '3 brews on 2 days, most on 10.03.2026 (2); last on 10.03.2026 2.',
      '0.7 litres, all in March 2026.',
    ],
    beans: [
      '1 bean from one country: Brazil.',
      '1 bean in one processing: Natural.',
      '1 bean from one roaster: Roastery South.',
      'Rated in one country: Brazil with 4 of 5 stars.',
    ],
  },
  'Last month': {
    overview: [
      'General 8 key figures',
      'Brews 2 brews',
      'Beans 0 beans',
      'Preparations 1 preparation',
      'Grinders 2 grinders',
    ],
    general: [
      'Grinders 2',
      'Preparations 1',
      'Total beans ground 0.04 kilograms',
      'Money spent on beans 15 €',
      'Total number of brews 2',
      'Consumed quantity 0.62 litres',
      'Brew time 0 hours 6 minutes',
      'Photos taken 1',
    ],
    brews: [
      '2 brews, all in February 2026.',
      '2 brews on 2 days, most on 05.02.2026 (1); last on 20.02.2026 1.',
      '0.62 litres, all in February 2026.',
    ],
    // Beans go by the day they were added, and none was added in February.
    beans: [
      'Nothing for this in the period.',
      'Nothing for this in the period.',
      'Nothing for this in the period.',
      'Nothing for this in the period.',
    ],
  },
  'This year': {
    overview: [
      'General 8 key figures',
      'Brews 6 brews',
      'Beans 2 beans',
      'Preparations 2 preparations',
      'Grinders 2 grinders',
    ],
    general: [
      'Grinders 2',
      'Preparations 2',
      'Total beans ground 0.11 kilograms',
      'Money spent on beans 36.5 €',
      'Total number of brews 6',
      'Consumed quantity 1.6 litres',
      'Brew time 0 hours 17 minutes',
      'Photos taken 2',
    ],
    brews: [
      '6 brews in 3 months, most in March 2026 (3); last in March 2026 3.',
      '6 brews on 5 days, most on 10.03.2026 (2); last on 10.03.2026 2.',
      '1.6 litres in 3 months, most in March 2026 (0.7); last in March 2026 0.7.',
    ],
    beans: [
      '2 beans from 2 countries, most from Colombia (1).',
      '2 beans in 2 processings, most Washed (1).',
      '2 beans from 2 roasters, most from Roastery North (1).',
      'Rated in 2 countries, best Brazil with 4 of 5 stars.',
    ],
  },
};

for (const [range, expected] of Object.entries(EXPECTED) as [
  StatisticRange,
  Expected,
][]) {
  test(`the period ${range} shows its numbers and charts`, async ({ page }) => {
    await startWithStatistics(page);
    if (range !== 'All time') {
      await chooseRange(statisticScreen(page, 'overview'), range);
    }
    await expectPageRows(page, expected.overview);

    await openStatisticPage(page, 'General');
    await expect.poll(() => generalNumbers(page)).toEqual(expected.general);
    await backToOverview(page);
    await openStatisticPage(page, 'Brews');
    await expect
      .poll(() => cardSentences(statisticScreen(page, 'page')))
      .toEqual(expected.brews);
    await backToOverview(page);
    await openStatisticPage(page, 'Beans');
    await expect
      .poll(() => cardSentences(statisticScreen(page, 'page')))
      .toEqual(expected.beans);
  });
}

test('a custom period follows the chosen dates', async ({ page }) => {
  await startWithStatistics(page);
  await openStatisticPage(page, 'General');
  await chooseRange(statisticScreen(page, 'page'), 'Custom');
  const sheet = statisticScreen(page, 'period sheet');
  // The sheet stays open, the focus on "From".
  const from = sheet.getByRole('button', { name: 'From Mar 1, 2026' });
  await expect(from).toBeFocused();
  await expect(
    sheet.getByRole('button', { name: 'To Mar 15, 2026' }),
  ).toBeVisible();
  await from.click();
  const calendar = page.locator('ion-datetime').filter({ visible: true });
  await calendar.getByRole('button', { name: 'Previous month' }).click();
  await calendar.getByRole('button', { name: /February 10\b/ }).click();
  await expect(
    sheet.getByRole('button', { name: 'From Feb 10, 2026' }),
  ).toBeVisible();
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toHaveCount(0);

  await expect(rangeRow(statisticScreen(page, 'page'))).toHaveAccessibleName(
    /Custom · 10\.02\.2026 to 15\.03\.2026/,
  );
  // 10 February to 15 March.
  await expect
    .poll(() => generalNumbers(page))
    .toEqual([
      'Grinders 2',
      'Preparations 2',
      'Total beans ground 0.07 kilograms',
      'Money spent on beans 9.5 €',
      'Total number of brews 4',
      'Consumed quantity 1.02 litres',
      'Brew time 0 hours 10 minutes',
      'Photos taken 2',
    ]);
});

test('the period stays between the overview and its pages, and starts with all time from the profile', async ({
  page,
}) => {
  await startWithStatistics(page);
  await chooseRange(statisticScreen(page, 'overview'), 'Last month');
  await openStatisticPage(page, 'Brews');
  await expect(rangeRow(statisticScreen(page, 'page'))).toHaveAccessibleName(
    /Last month · February 2026/,
  );
  await backToOverview(page);
  await expect(
    rangeRow(statisticScreen(page, 'overview')),
  ).toHaveAccessibleName(/Last month/);

  // Back to the profile and in again.
  await openStatistics(page);
  await expect(
    rangeRow(statisticScreen(page, 'overview')),
  ).toHaveAccessibleName(/All time · since May 2025/);
  await expect(pageRow(page, 'Brews')).toHaveAccessibleName('Brews 9 brews');
});
