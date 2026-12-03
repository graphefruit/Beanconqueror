import type { Page, TestInfo } from '@playwright/test';

import {
  generateDataSet,
  withBrewsOfTwoBeans,
  type SyntheticDataSet,
} from '../support/synthetic-data';
import type { PerfTier } from './budgets';
import {
  installPerfObserver,
  measureMachineLoad,
  seedDatabase,
  throttleCpu,
  waitUntilSettled,
} from './perf';

// The data ends at the start of today (UTC), so the newest brews are from yesterday and "time
// since the last brew" and the analytics reminder behave like for an active user. Within one day
// the data is the same on every run.
export const END_DATE = new Date(new Date().setUTCHours(0, 0, 0, 0));

const dataSets = new Map<PerfTier, { data: SyntheticDataSet; json: string }>();

/** The synthetic data of `tier` brews, built once per run. */
export function dataSet(tier: PerfTier) {
  let entry = dataSets.get(tier);
  if (!entry) {
    const data = withBrewsOfTwoBeans(
      generateDataSet({ brews: tier, endDate: END_DATE }),
    );
    entry = { data, json: JSON.stringify(data) };
    dataSets.set(tier, entry);
  }
  return entry;
}

export function tabBar(page: Page) {
  return page.getByRole('tablist').filter({
    has: page.getByRole('tab', { name: 'Home', exact: true }),
  });
}

/** Seeds the database, throttles the CPU and starts the app until the home screen is interactive. */
export async function startWithData(
  page: Page,
  tier: PerfTier,
  testInfo: TestInfo,
  { data, json } = dataSet(tier),
) {
  await measureMachineLoad(testInfo, 'before');
  await installPerfObserver(page);
  await seedDatabase(page, data, json);
  await throttleCpu(page);
  await page.goto('/');
  const start = await waitUntilSettled(
    page,
    { selector: '.card-title-text', text: String(tier) },
    'navigation',
  );
  return { data, start };
}
