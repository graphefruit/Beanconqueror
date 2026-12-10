import { expect, test } from './fixtures';
import {
  chooseStatistic,
  expectCharts,
  generalNumbers,
  openStatistics,
  startWithStatistics,
  statisticPage,
  type StatisticRange,
} from './support/statistics';

/**
 * The statistics page as it is: the numbers of the General tab and the data of every chart, read
 * from the text alternatives of the charts, for each period. The data set is in
 * `support/statistics.ts`; the clock stands at 15 March 2026.
 *
 * Kept as the app shows it today, including what may look odd: the grinder charts sum the ground
 * weight while "Total beans ground" prefers the weight of the beans put in, the brews per day go
 * by the name "Total brews", the usage histories list every grinder and preparation method that
 * has a brew at all, and grinders, preparation methods and photos count by the day they were added.
 */

interface Expected {
  general: string[];
  brews: string[];
  beans: string[];
  preparations: string[];
  grinders: string[];
}

const THIS_MONTH: Expected = {
  general: [
    'Grinders: 0',
    'Preparation Methods: 1',
    'Total beans ground: 0.05 kg',
    'Money spent on beans: 9.5 €',
    'Total number of brews: 3',
    'Consumed quantity (kg / l): 0.7',
    'Brew time: 00:07:10',
    'Photos taken: 1',
  ],
  brews: [
    'Total brews. Total brews: March - 2026 3',
    'Brews per day. Total brews: 03.03.26 1, 10.03.26 2',
    'Consumed quantity (kg / l). Consumed quantity (kg/l): March - 2026 0.7',
  ],
  beans: [
    'Beans by Country. Brazil 1',
    'Beans by Processing. Natural 1',
    'Beans by Roaster. Roastery South 1',
    'Average Bean Rating by Country. Average Rating: Brazil 4',
  ],
  preparations: [
    'Preparation method use. V60 1, AeroPress 2',
    'Preparation method usage history. V60: March - 2026 1. AeroPress: March - 2026 2',
  ],
  grinders: [
    'Total beans ground (g). Total beans ground: March - 2026 49',
    'Grinder usage history. Hand grinder: March - 2026 1. Electric: March - 2026 2',
  ],
};

const EXPECTED: Record<StatisticRange, Expected> = {
  ALL: {
    general: [
      'Grinders: 2',
      'Preparation Methods: 2',
      'Total beans ground: 0.15 kg',
      'Money spent on beans: 56.5 €',
      'Total number of brews: 9',
      'Consumed quantity (kg / l): 2.35',
      'Brew time: 00:25:00',
      'Photos taken: 2',
    ],
    brews: [
      'Total brews. Total brews: May - 2025 1, November - 2025 1, December - 2025 1, January - 2026 1, February - 2026 2, March - 2026 3',
      'Brews per day. Total brews: 20.05.25 1, 10.11.25 1, 20.12.25 1, 15.01.26 1, 05.02.26 1, 20.02.26 1, 03.03.26 1, 10.03.26 2',
      'Consumed quantity (kg / l). Consumed quantity (kg/l): May - 2025 0.25, November - 2025 0.26, December - 2025 0.24, January - 2026 0.28, February - 2026 0.62, March - 2026 0.7',
    ],
    beans: [
      'Beans by Country. Indonesia 1, Kenya 1, Colombia 1, Brazil 1',
      'Beans by Processing. Wet-hulled 1, Washed 2, Natural 1',
      'Beans by Roaster. Roastery South 2, Roastery North 2',
      'Average Bean Rating by Country. Average Rating: Indonesia 5, Kenya 4, Colombia 3, Brazil 4',
    ],
    preparations: [
      'Preparation method use. V60 7, AeroPress 2',
      'Preparation method usage history. V60: May - 2025 1, November - 2025 1, December - 2025 1, January - 2026 1, February - 2026 2, March - 2026 1. AeroPress: May - 2025 0, November - 2025 0, December - 2025 0, January - 2026 0, February - 2026 0, March - 2026 2',
    ],
    grinders: [
      'Total beans ground (g). Total beans ground: May - 2025 15, November - 2025 16, December - 2025 17, January - 2026 18, February - 2026 38, March - 2026 49',
      'Grinder usage history. Hand grinder: May - 2025 1, November - 2025 1, December - 2025 1, January - 2026 1, February - 2026 1, March - 2026 1. Electric: May - 2025 0, November - 2025 0, December - 2025 0, January - 2026 0, February - 2026 1, March - 2026 2',
    ],
  },
  THIS_MONTH,
  LAST_MONTH: {
    general: [
      'Grinders: 1',
      'Preparation Methods: 0',
      'Total beans ground: 0.04 kg',
      'Money spent on beans: 15 €',
      'Total number of brews: 2',
      'Consumed quantity (kg / l): 0.62',
      'Brew time: 00:06:50',
      'Photos taken: 1',
    ],
    brews: [
      'Total brews. Total brews: February - 2026 2',
      'Brews per day. Total brews: 05.02.26 1, 20.02.26 1',
      'Consumed quantity (kg / l). Consumed quantity (kg/l): February - 2026 0.62',
    ],
    // Beans go by the day they were added, and none was added in February.
    beans: [
      'Beans by Country. No data',
      'Beans by Processing. No data',
      'Beans by Roaster. No data',
      'Average Bean Rating by Country. No data',
    ],
    preparations: [
      'Preparation method use. V60 2',
      'Preparation method usage history. V60: February - 2026 2. AeroPress: February - 2026 0',
    ],
    grinders: [
      'Total beans ground (g). Total beans ground: February - 2026 38',
      'Grinder usage history. Hand grinder: February - 2026 1. Electric: February - 2026 1',
    ],
  },
  THIS_YEAR: {
    general: [
      'Grinders: 1',
      'Preparation Methods: 1',
      'Total beans ground: 0.11 kg',
      'Money spent on beans: 36.5 €',
      'Total number of brews: 6',
      'Consumed quantity (kg / l): 1.6',
      'Brew time: 00:17:00',
      'Photos taken: 2',
    ],
    brews: [
      'Total brews. Total brews: January - 2026 1, February - 2026 2, March - 2026 3',
      'Brews per day. Total brews: 15.01.26 1, 05.02.26 1, 20.02.26 1, 03.03.26 1, 10.03.26 2',
      'Consumed quantity (kg / l). Consumed quantity (kg/l): January - 2026 0.28, February - 2026 0.62, March - 2026 0.7',
    ],
    beans: [
      'Beans by Country. Colombia 1, Brazil 1',
      'Beans by Processing. Washed 1, Natural 1',
      'Beans by Roaster. Roastery North 1, Roastery South 1',
      'Average Bean Rating by Country. Average Rating: Colombia 3, Brazil 4',
    ],
    preparations: [
      'Preparation method use. V60 4, AeroPress 2',
      'Preparation method usage history. V60: January - 2026 1, February - 2026 2, March - 2026 1. AeroPress: January - 2026 0, February - 2026 0, March - 2026 2',
    ],
    grinders: [
      'Total beans ground (g). Total beans ground: January - 2026 18, February - 2026 38, March - 2026 49',
      'Grinder usage history. Hand grinder: January - 2026 1, February - 2026 1, March - 2026 1. Electric: January - 2026 0, February - 2026 1, March - 2026 2',
    ],
  },
  // Custom starts with the first of the month up to today.
  CUSTOM: THIS_MONTH,
};

for (const [range, expected] of Object.entries(EXPECTED) as [
  StatisticRange,
  Expected,
][]) {
  test(`the period ${range} shows its numbers and charts`, async ({ page }) => {
    await startWithStatistics(page);
    if (range !== 'ALL') {
      await chooseStatistic(page, range);
    }
    await expect.poll(() => generalNumbers(page)).toEqual(expected.general);

    await chooseStatistic(page, 'BREWS');
    await expectCharts(page, expected.brews);
    await chooseStatistic(page, 'BEANS');
    await expectCharts(page, expected.beans);
    await chooseStatistic(page, 'PREPARATIONS');
    await expectCharts(page, expected.preparations);
    await chooseStatistic(page, 'GRINDERS');
    await expectCharts(page, expected.grinders);
  });
}

test('a custom period follows the chosen dates', async ({ page }) => {
  await startWithStatistics(page);
  await chooseStatistic(page, 'CUSTOM');
  const range = statisticPage(page);
  await expect(
    range.getByRole('button', { name: 'To Mar 15, 2026' }),
  ).toBeVisible();
  await range.getByRole('button', { name: 'From Mar 1, 2026' }).click();
  await expect(page.getByRole('dialog', { name: 'From' })).toBeVisible();
  const calendar = page.locator('ion-datetime').filter({ visible: true });
  await calendar.getByRole('button', { name: 'Previous month' }).click();
  await calendar.getByRole('button', { name: /February 10\b/ }).click();
  await expect(
    page.locator('ion-datetime').filter({ visible: true }),
  ).toHaveCount(0);

  await expect(
    range.getByRole('button', { name: 'From Feb 10, 2026' }),
  ).toBeVisible();
  // 10 February to 15 March.
  await expect
    .poll(() => generalNumbers(page))
    .toEqual([
      'Grinders: 1',
      'Preparation Methods: 1',
      'Total beans ground: 0.07 kg',
      'Money spent on beans: 9.5 €',
      'Total number of brews: 4',
      'Consumed quantity (kg / l): 1.02',
      'Brew time: 00:10:40',
      'Photos taken: 2',
    ]);
  await chooseStatistic(page, 'BREWS');
  await expectCharts(page, [
    'Total brews. Total brews: February - 2026 1, March - 2026 3',
    'Brews per day. Total brews: 20.02.26 1, 03.03.26 1, 10.03.26 2',
    'Consumed quantity (kg / l). Consumed quantity (kg/l): February - 2026 0.32, March - 2026 0.7',
  ]);
});

test('the page starts with all time again when it is opened again', async ({
  page,
}) => {
  await startWithStatistics(page);
  await chooseStatistic(page, 'LAST_MONTH');
  await expect
    .poll(() => generalNumbers(page))
    .toEqual(EXPECTED.LAST_MONTH.general);

  // Back to the profile and in again.
  await openStatistics(page);

  await expect(
    statisticPage(page).locator('ion-segment-button[value="ALL"]'),
  ).toHaveClass(/segment-button-checked/);
  await expect.poll(() => generalNumbers(page)).toEqual(EXPECTED.ALL.general);
});
