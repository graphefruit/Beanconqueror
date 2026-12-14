import { expect, test, type Page } from '@playwright/test';

import { LIVE_GRAPH, measureStream, type LiveGraphView } from '../perf/perf';
import { openAddBrew, showBrewsTab } from '../support/brew-form';
import { generateDataSet } from '../support/synthetic-data';
import {
  APKS,
  BUILDS,
  clearAppData,
  closeApp,
  coldStart,
  installApp,
  instrument,
  report,
  seedRunningApp,
  thermal,
  waitForStart,
  type Build,
  type Series,
} from './device';

/**
 * The measurement of e2e/perf/live-graph.perf.ts on a phone: the live graph while a brew runs, in
 * the brew form and maximized (brew-flow), two windows of `LIVE_GRAPH.windowMs` each. Measures
 * only: the values are printed as `DEVICE {…}` lines, no budget is checked. Each build gets a
 * warm-up run (run 0) first, as in e2e/device/large-data.device.ts.
 *
 * The values come from the same simulation as in the browser, so no scale or pressure device is
 * needed and the runs on different phones get the same load. The app feeds it only where Ionic
 * does not see Capacitor, so the test removes `capacitor` from the platforms Ionic detected at
 * start-up (`window.Ionic.platforms`, read by every `Platform.is`) before it opens the brew form.
 * The rest of the app stays native; the brew is never saved and the app is closed afterwards.
 *
 *   pnpm e2e:device live-graph | grep '^DEVICE'
 *   DEVICE_BUILDS=release DEVICE_RUNS=5 pnpm e2e:device live-graph
 */

const RUNS = Number(process.env.DEVICE_RUNS ?? 3);
const BREWS = 3;

test.describe.configure({ mode: 'serial' });

/** Makes the brew graph take its browser branch: simulated values, every line shown. */
async function simulateValues(page: Page): Promise<void> {
  await page.evaluate(() => {
    const ionic = (window as unknown as { Ionic?: { platforms?: string[] } })
      .Ionic;
    if (!ionic?.platforms?.includes('capacitor')) {
      throw new Error('Ionic platforms not found');
    }
    ionic.platforms = ionic.platforms.filter((name) => name !== 'capacitor');
  });
}

async function measure(series: Series, view: LiveGraphView): Promise<void> {
  const app = await coldStart();
  const page = app.page;
  await instrument(page);
  await waitForStart(page, String(BREWS), app.launchedAt);
  await simulateValues(page);
  await showBrewsTab(page);
  await openAddBrew(page);
  await expect(page.locator(LIVE_GRAPH.canvases.form).first()).toBeAttached({
    timeout: 30_000,
  });
  await page.getByRole('button', { name: 'Start timer' }).click();
  // While the timer runs, the bar "Brewing" shows "Done · 0:01".
  await expect(page.getByRole('button', { name: /^Done\b/ })).toBeVisible();
  if (view === 'maximized') {
    await page.getByRole('button', { name: 'Maximize flow graph' }).click();
    await expect(
      page.locator(LIVE_GRAPH.canvases.maximized).first(),
    ).toBeVisible({ timeout: 30_000 });
  }
  const name = view === 'form' ? 'live graph' : 'live graph maximized';
  const selector = LIVE_GRAPH.canvases[view];
  const early = await measureStream(page, selector, LIVE_GRAPH.windowMs);
  const late = await measureStream(page, selector, LIVE_GRAPH.windowMs);
  report(series, `${name} early`, { ...early });
  report(series, `${name} late`, { ...late });
  report(series, `thermal after ${name}`, { ...(await thermal()) });
  await closeApp(app);
  // The simulation sends a value every 100 ms; without it the graph would not paint at all. A
  // quarter of that, not half as in the browser: a slow phone may paint less often.
  expect(late.paints, 'the graph went on painting').toBeGreaterThan(
    LIVE_GRAPH.windowMs / 100 / 4,
  );
}

test('live graph while values stream in', async () => {
  // About three minutes per measurement: start, two windows, closing.
  test.setTimeout((5 + (RUNS + 1) * BUILDS.length * 2 * 3) * 60_000);
  let installed: Build | undefined;
  for (let run = 0; run <= RUNS; run++) {
    for (const build of BUILDS) {
      if (installed !== build) {
        await installApp(APKS[build]);
        installed = build;
        await clearAppData();
        const app = await coldStart();
        await seedRunningApp(
          app.page,
          generateDataSet({ brews: BREWS, beans: 2, archivedBeanShare: 0 }),
        );
        await closeApp(app);
      }
      const series = { build, brews: BREWS, run };
      await measure(series, 'form');
      await measure(series, 'maximized');
    }
  }
});
