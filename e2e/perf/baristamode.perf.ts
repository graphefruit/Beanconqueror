import type { Page, TestInfo } from '@playwright/test';

import { expect, test } from '../fixtures';
import { generateDataSet } from '../support/synthetic-data';
import { SHOT_BUDGETS, type ShotBudget, type ShotTier } from './budgets';
import {
  busyNote,
  CPU_THROTTLING,
  installPerfObserver,
  measureMachineLoad,
  report,
  seedDatabase,
  throttleCpu,
  waitUntilSettled,
} from './perf';

/**
 * The barista mode with the shots of a café: start, shot list and statistics under CPU
 * throttling. Only with `PERF_SHOTS`, so a plain `pnpm e2e:perf` and the nightly run leave it
 * out until its budgets are confirmed: `PERF_SHOTS=10000,30000` checks the values against the
 * budgets in `budgets.ts`, other numbers only measure.
 * The machine's screen is left out: it connects to the Sanremo YOU first.
 */

/**
 * The sentence of the first chart card. The cards are rendered in one go, so once it is shown
 * all charts are; their bars may stand below the screen or be left out for an empty day.
 */
const CHARTS = 'app-baristamode-statistics app-statistic-card .say';

const SHOT_TIERS =
  process.env.PERF_SHOTS?.split(',').map(Number).filter(Boolean) ?? [];

/** Brews next to the shots, as a home user of the app has them. */
const BREWS = 1_000;

// As in large-data.perf.ts: the newest shots are from yesterday, so every time window has some.
const END_DATE = new Date(new Date().setUTCHours(0, 0, 0, 0));

const dataSets = new Map<number, string>();
function dataSet(shots: number): string {
  let json = dataSets.get(shots);
  if (!json) {
    json = JSON.stringify(
      generateDataSet({ brews: BREWS, shots, endDate: END_DATE }),
    );
    dataSets.set(shots, json);
  }
  return json;
}

/** Compares a value with its budget. */
function checkBudget(
  name: keyof ShotBudget,
  value: number,
  budget: ShotBudget | undefined,
  testInfo: TestInfo,
) {
  // The budgets are set for 4x throttling; other values only produce measurements.
  if (CPU_THROTTLING !== 4 || budget === undefined) {
    return;
  }
  expect
    .soft(value, `${name} (budget ${budget[name]} ms${busyNote(testInfo)})`)
    .toBeLessThanOrEqual(budget[name]);
}

async function startWithShots(page: Page, shots: number, testInfo: TestInfo) {
  await measureMachineLoad(testInfo, 'before');
  await installPerfObserver(page);
  const json = dataSet(shots);
  await seedDatabase(page, JSON.parse(json) as object, json);
  await throttleCpu(page);
  await page.goto('/');
  return waitUntilSettled(
    page,
    { selector: '.card-title-text', text: String(BREWS) },
    'navigation',
  );
}

/** Shows a screen of the barista mode the way the router does and marks the moment. */
async function showMarked(page: Page, route: string, mark: string) {
  await page.evaluate(
    ({ path, mark }) => {
      performance.mark(mark);
      history.pushState({}, '', path);
      dispatchEvent(new PopStateEvent('popstate'));
    },
    { path: route, mark },
  );
}

for (const shots of SHOT_TIERS) {
  test.describe(`${shots} shots`, () => {
    const budget: ShotBudget | undefined = SHOT_BUDGETS[shots as ShotTier];

    test('start until the home screen is interactive', async ({
      page,
    }, testInfo) => {
      const start = await startWithShots(page, shots, testInfo);
      await measureMachineLoad(testInfo, 'after');
      report(testInfo, BREWS, 'barista start', { shots, ...start });
      checkBudget('shotStart', start.settled, budget, testInfo);
    });

    test('shot list opens', async ({ page }, testInfo) => {
      await startWithShots(page, shots, testInfo);
      await showMarked(page, '/baristamode/brews', 'shots');
      const list = await waitUntilSettled(
        page,
        { selector: 'baristamode-brew-information ion-card' },
        { mark: 'shots' },
      );
      await measureMachineLoad(testInfo, 'after');
      report(testInfo, BREWS, 'barista shot list', {
        shots,
        open: list.settled,
        openVisible: list.visible,
        openLongestTask: list.longestTask,
      });
      checkBudget('shotListOpen', list.settled, budget, testInfo);
    });

    test('statistics open and draw the charts of every time window', async ({
      page,
    }, testInfo) => {
      await startWithShots(page, shots, testInfo);
      await showMarked(page, '/baristamode/statistics', 'statistics');
      const general = await waitUntilSettled(
        page,
        { selector: '.stat-value', text: String(shots) },
        { mark: 'statistics' },
      );
      const daily = await waitUntilSettled(
        page,
        { selector: CHARTS },
        { mark: 'statistics' },
      );
      const values: Record<string, number> = {
        shots,
        open: general.settled,
        openVisible: general.visible,
        openLongestTask: general.longestTask,
        dailyCharts: daily.settled,
        dailyChartsLongestTask: daily.longestTask,
      };
      for (const [segment, key] of [
        ['WEEKLY', 'weekly'],
        ['MONTHLY', 'monthly'],
        ['ALL_TIME', 'allTime'],
      ] as const) {
        await page
          .locator(
            `app-baristamode-statistics ion-segment-button[value="${segment}"]`,
          )
          .click();
        // The cards stay and only change their content, so only `settled` counts.
        const charts = await waitUntilSettled(
          page,
          { selector: CHARTS },
          'input',
        );
        values[`${key}Charts`] = charts.settled;
        values[`${key}ChartsLongestTask`] = charts.longestTask;
      }
      await measureMachineLoad(testInfo, 'after');
      report(testInfo, BREWS, 'barista statistics', values);
      checkBudget('shotStatisticsOpen', general.settled, budget, testInfo);
      checkBudget('shotDailyCharts', daily.settled, budget, testInfo);
      for (const key of ['weekly', 'monthly', 'allTime']) {
        checkBudget(
          'shotWindowCharts',
          values[`${key}Charts`],
          budget,
          testInfo,
        );
      }
    });
  });
}
