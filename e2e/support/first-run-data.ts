import { expect, type Page } from '@playwright/test';

import { seedDatabase } from './seed';
import { readStoredValue } from './stored-values';
import {
  generateDataSet,
  type SyntheticDataSet,
  type SyntheticSettings,
} from './synthetic-data';

/** The time the browser clock is set to in the tests of the first-run dialogs. */
export const FIRST_RUN_NOW = new Date('2026-11-01T18:00:00Z');

export const DAY_SECONDS = 86_400;

/** The analytics settings as the app stores them. */
export interface StoredAnalyticsSettings {
  welcome_page_showed: boolean;
  matomo_analytics?: boolean;
  matomo_analytics_id?: string;
  matomo_analytics_last_question: number;
}

export interface FirstRunData {
  beans?: number;
  brews?: number;
  /** Changes to the settings; `undefined` leaves a value out, as before it was answered. */
  settings?: Partial<
    Record<keyof SyntheticSettings | keyof StoredAnalyticsSettings, unknown>
  >;
  /** The update screens seen before `whats_new_seen` was stored; the highest counts as seen. */
  displayedUpdateScreens?: string[];
}

/** A returning installation with the given numbers of beans and brews. */
export function createFirstRunData(data: FirstRunData = {}): SyntheticDataSet {
  const set = generateDataSet({
    brews: data.brews ?? 0,
    beans: data.beans ?? 1,
    endDate: FIRST_RUN_NOW,
  });
  const settings: Record<string, unknown> = {
    ...set.SETTINGS[0],
    ...data.settings,
  };
  for (const [key, value] of Object.entries(settings)) {
    if (value === undefined) {
      delete settings[key];
    }
  }
  set.SETTINGS = [settings as unknown as SyntheticSettings];
  if (data.displayedUpdateScreens) {
    set.VERSION[0].alreadyDisplayedVersions = [...data.displayedUpdateScreens];
  }
  return set;
}

/** Starts the app with the data, the browser clock at `FIRST_RUN_NOW`. */
export async function startWith(
  page: Page,
  data: FirstRunData = {},
): Promise<void> {
  await page.clock.install({ time: FIRST_RUN_NOW });
  await seedDatabase(page, createFirstRunData(data));
  await page.goto('/');
}

export async function storedAnalytics(
  page: Page,
): Promise<StoredAnalyticsSettings | undefined> {
  const [settings] =
    (await readStoredValue<StoredAnalyticsSettings[]>(page, 'SETTINGS')) ?? [];
  return settings;
}

/** `user.whats_new_seen`: the version "What's new" was last shown for. */
export async function storedWhatsNewSeen(
  page: Page,
): Promise<string | undefined> {
  const [settings] =
    (await readStoredValue<{ user?: { whats_new_seen?: string } }[]>(
      page,
      'SETTINGS',
    )) ?? [];
  return settings?.user?.whats_new_seen;
}

/**
 * The web build sends nothing to the analytics server until tracking is switched on; once it
 * is, the requests are answered here instead of leaving the test.
 */
export async function answerAnalyticsRequests(page: Page): Promise<void> {
  await page.route('https://analytics-beanconqueror.com/**', (route) =>
    route.fulfill({ status: 204 }),
  );
}

/** The parts of Angular's development hooks (development build only) the tests use. */
export interface AngularDevHooks {
  getComponent(element: Element): unknown;
}

/**
 * Waits until the app has gone through its start, the dialogs on start included, so that a
 * dialog that is not open by then is not opened at all.
 */
export async function startDone(page: Page): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const ng = (window as unknown as { ng?: AngularDevHooks }).ng;
        const root = document.querySelector('app-root');
        if (!ng || !root) {
          return 0;
        }
        const app = ng.getComponent(root) as {
          uiHelper?: { isAppReady?: number };
        };
        return app.uiHelper?.isAppReady ?? 0;
      }),
    )
    .toBe(1);
}
