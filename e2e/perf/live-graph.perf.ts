import type { Page, TestInfo } from '@playwright/test';

import { expect, test } from '../fixtures';
import { openAddBrew, showBrewsTab } from '../support/brew-form';
import { generateDataSet } from '../support/synthetic-data';
import { LIVE_GRAPH_BUDGETS, type LiveGraphBudget } from './budgets';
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
 */

const WINDOW_MS = LIVE_GRAPH.windowMs;
const BREWS = 3;

async function startBrew(page: Page, testInfo: TestInfo) {
  await measureMachineLoad(testInfo, 'before');
  await installPerfObserver(page);
  await seedDatabase(
    page,
    generateDataSet({ brews: BREWS, beans: 2, archivedBeanShare: 0 }),
  );
  await page.goto('/');
  await expect(page).toHaveURL(/\/home\/dashboard$/);
  await showBrewsTab(page);
  await openAddBrew(page);
  await expect(page.locator(LIVE_GRAPH.canvases.form).first()).toBeAttached({
    timeout: 10_000,
  });
  // Only the running brew is measured, so the start is not throttled.
  await throttleCpu(page);
  await page.getByRole('button', { name: 'Start timer' }).click();
  // While the timer runs, the bar "Brewing" shows "Done · 0:01".
  await expect(page.getByRole('button', { name: /^Done\b/ })).toBeVisible();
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
