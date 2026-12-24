import type { Page, TestInfo } from '@playwright/test';

import { expect, test } from '../fixtures';
import { openAddBrew, showBrewsTab } from '../support/brew-form';
import { generateDataSet } from '../support/synthetic-data';
import { LIVE_GRAPH_BUDGETS, type LiveGraphBudget } from './budgets';
import {
  brewedAsEspresso,
  expectNoReadingLost,
  measureBackToForm,
  measureLiveStart,
  plugInThermometer,
  saveAndCountReadings,
  THERMOMETER,
  withLiveViewOnStart,
  type LiveStart,
} from './live-start';
import {
  busyNote,
  CPU_THROTTLING,
  installPerfObserver,
  LIVE_GRAPH,
  measureMachineLoad,
  measureStream,
  report,
  seedDatabase,
  throttleCpu,
  type LiveGraphView,
  type StreamResult,
} from './perf';

/**
 * The live graph while a brew runs, in the brew form and maximized (brew-flow). The browser build
 * feeds simulated weight, flow, pressure and temperature every 100 ms while the timer runs, so no
 * device is needed. Run alone with `pnpm e2e:perf e2e/perf/live-graph.perf.ts` (the path, as a bare
 * `live-graph` also matches every spec in a worktree named after it). The same measurement on a
 * phone: e2e/device/live-graph.device.ts.
 *
 * Two windows of `LIVE_GRAPH.windowMs` one after the other. A small data set, as the graph does
 * not depend on the number of brews.
 *
 * The start that opens the live view by itself and the way back into the form (live-start.ts) are
 * measured from the tap, `pnpm e2e:perf e2e/perf/live-graph.perf.ts -g "live view"` runs them alone.
 * They have no budgets yet (budgets.ts), but fail when a reading of the brew is not recorded.
 */

const WINDOW_MS = LIVE_GRAPH.windowMs;
const BREWS = 3;
const DATA = brewedAsEspresso(
  generateDataSet({
    brews: BREWS,
    beans: 2,
    archivedBeanShare: 0,
  }),
);

/** Starts the app up to the home screen. */
async function startApp(page: Page, testInfo: TestInfo, data: object) {
  await measureMachineLoad(testInfo, 'before');
  await installPerfObserver(page);
  await seedDatabase(page, data);
  await page.goto('/');
  await expect(page).toHaveURL(/\/home\/dashboard$/);
}

/** Opens the form of a new brew. Only the brew is measured, so the CPU is throttled from here on. */
async function openThrottledForm(page: Page) {
  await showBrewsTab(page);
  await openAddBrew(page);
  await expect(page.locator(LIVE_GRAPH.canvases.form).first()).toBeAttached({
    timeout: 10_000,
  });
  await throttleCpu(page);
}

async function startBrew(page: Page, testInfo: TestInfo) {
  await startApp(page, testInfo, DATA);
  await openThrottledForm(page);
  await page.getByRole('button', { name: 'Start timer' }).click();
  // While the timer runs, the bar shows "Done · 0:01".
  await expect(page.getByRole('button', { name: /^Done\b/ })).toBeVisible();
}

/** Starts a brew whose live view opens by itself. */
async function startIntoLiveView(
  page: Page,
  testInfo: TestInfo,
  milliseconds = false,
): Promise<LiveStart> {
  await page.addInitScript(plugInThermometer, THERMOMETER);
  await startApp(page, testInfo, withLiveViewOnStart(DATA, milliseconds));
  await openThrottledForm(page);
  return measureLiveStart(page);
}

async function measureWindows(
  page: Page,
  testInfo: TestInfo,
  view: LiveGraphView,
) {
  const selector = LIVE_GRAPH.canvases[view];
  const name = view === 'form' ? 'live graph' : 'live graph maximized';
  const early = await measureStream(page, selector, WINDOW_MS);
  const late = await measureStream(page, selector, WINDOW_MS);
  await measureMachineLoad(testInfo, 'after');
  report(testInfo, BREWS, `${name} early`, { ...early });
  report(testInfo, BREWS, `${name} late`, { ...late });
  // The simulation sends a value every 100 ms; a graph that keeps up paints about as often.
  expect(late.paints, 'the graph went on painting').toBeGreaterThan(
    WINDOW_MS / 100 / 2,
  );
  if (CPU_THROTTLING === 4) {
    checkBudget(early, LIVE_GRAPH_BUDGETS[view], testInfo);
    checkBudget(late, LIVE_GRAPH_BUDGETS[view], testInfo);
  }
}

function checkBudget(
  result: StreamResult,
  budget: LiveGraphBudget,
  testInfo: TestInfo,
) {
  for (const name of Object.keys(budget) as (keyof LiveGraphBudget)[]) {
    expect
      .soft(
        result[name],
        `${name} (budget ${budget[name]}${busyNote(testInfo)})`,
      )
      .toBeLessThanOrEqual(budget[name]);
  }
}

test('live graph in the brew form while values stream in', async ({
  page,
}, testInfo) => {
  await startBrew(page, testInfo);
  await measureWindows(page, testInfo, 'form');
});

test('maximized live graph while values stream in', async ({
  page,
}, testInfo) => {
  await startBrew(page, testInfo);
  await page.getByRole('button', { name: 'Maximize flow graph' }).click();
  await expect(page.locator(LIVE_GRAPH.canvases.maximized).first()).toBeVisible(
    { timeout: 10_000 },
  );
  await measureWindows(page, testInfo, 'maximized');
});

for (const milliseconds of [false, true]) {
  const suffix = milliseconds ? ' with milliseconds' : '';

  test(`start that opens the live view by itself${suffix}`, async ({
    page,
  }, testInfo) => {
    const start = await startIntoLiveView(page, testInfo, milliseconds);
    await measureMachineLoad(testInfo, 'after');
    await measureBackToForm(page);
    const readings = await saveAndCountReadings(page);
    report(testInfo, BREWS, `live view start${suffix}`, {
      ...start,
      ...readings,
    });
    expectNoReadingLost(readings);
  });
}

test('back from the live view to the form after "Done"', async ({
  page,
}, testInfo) => {
  await startIntoLiveView(page, testInfo);
  // As long as an espresso: the form's graph has to draw the whole brew when it shows again.
  await measureStream(page, LIVE_GRAPH.canvases.maximized, WINDOW_MS);
  const back = await measureBackToForm(page);
  await measureMachineLoad(testInfo, 'after');
  const readings = await saveAndCountReadings(page);
  report(testInfo, BREWS, 'live view back', { ...back, ...readings });
  expectNoReadingLost(readings);
});
