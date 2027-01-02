import { expect, type Locator, type Page } from '@playwright/test';

import { BEANS, createBeanDataSet, type BeanDataSet } from './bean-data';
import { BEAN_TEST_NOW } from './beans';
import { openFromProfile } from './profile';
import { seedDatabase } from './seed';
import { readStoredValue } from './stored-values';
import type { SyntheticBrew, SyntheticVessel } from './synthetic-data';

/**
 * Data and helpers for the vessel tests: the data set of the bean tests with four vessels, one of
 * them a typo of another, and the vessel shown on the brew cards. The profile lists the vessels
 * because there are some.
 */

export const VESSELS = {
  /** 238 g, with the three brews of "Delta Minus". */
  carafe: 'Hario carafe',
  /** The same carafe typed wrong, with the latest brew. */
  typo: 'Hario crafe',
  /** Never used. */
  mug: 'Mug',
  /** Archived, with no brew. */
  archived: 'Old jug',
} as const;

function vesselUuid(index: number): string {
  return `vessel-00-4000-8000-${String(index).padStart(12, '0')}`;
}

export function createVesselDataSet(): BeanDataSet {
  const base = createBeanDataSet({ now: BEAN_TEST_NOW });
  const created = Math.floor(BEAN_TEST_NOW.getTime() / 1000) - 365 * 86_400;
  const vessel = (
    index: number,
    name: string,
    weight: number,
    finished = false,
  ): SyntheticVessel => ({
    name,
    weight,
    finished,
    sort_index: index,
    config: { uuid: vesselUuid(index), unix_timestamp: created + index },
  });
  const vessels = [
    vessel(0, VESSELS.carafe, 238),
    vessel(1, VESSELS.typo, 238),
    vessel(2, VESSELS.mug, 310.5),
    vessel(3, VESSELS.archived, 400, true),
  ];
  const overused = base.BEANS.find((bean) => bean.name === BEANS.overused)!
    .config.uuid;
  const latest = [...base.BREWS].sort(
    (a, b) => b.config.unix_timestamp - a.config.unix_timestamp,
  )[0];
  const brews = base.BREWS.map((brew) => ({
    ...brew,
    vessel:
      brew === latest
        ? vessels[1].config.uuid
        : brew.bean === overused
          ? vessels[0].config.uuid
          : '',
  }));
  return { ...base, BREWS: brews, VESSEL: vessels };
}

/**
 * Starts the app holding the vessel data set, with the browser clock at `BEAN_TEST_NOW`, and
 * shows the list of vessels.
 */
export async function startWithVessels(
  page: Page,
  data: BeanDataSet = createVesselDataSet(),
): Promise<void> {
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, data);
  await page.goto('/');
  await openFromProfile(page, 'Vessels');
  await expect(page.getByRole('button', { name: 'Add vessel' })).toBeVisible();
}

export async function storedVessels(page: Page): Promise<SyntheticVessel[]> {
  return (await readStoredValue<SyntheticVessel[]>(page, 'VESSEL')) ?? [];
}

export async function storedVessel(
  page: Page,
  name: string,
): Promise<SyntheticVessel | undefined> {
  return (await storedVessels(page)).find((vessel) => vessel.name === name);
}

/** The uuids of the vessels of the stored brews that have one. */
export async function storedBrewVessels(page: Page): Promise<string[]> {
  const brews = (await readStoredValue<SyntheticBrew[]>(page, 'BREWS')) ?? [];
  return brews.map((brew) => brew.vessel).filter((uuid) => uuid !== '');
}

/** The page of a vessel, not the list left open below it in the stack. */
export function vesselDetailPage(page: Page): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return page.locator('app-vessel-detail-page');
}
