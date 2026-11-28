import { expect, type Locator, type Page } from '@playwright/test';

import {
  BEANS,
  createBeanDataSet,
  type BeanDataSet,
  type BeanTestSettings,
} from './bean-data';
import { BEAN_TEST_NOW } from './beans';
import { seedDatabase } from './seed';
import type { SyntheticBrew } from './synthetic-data';

/**
 * Data and helpers for the Home tab (the dashboard). The data set is the one of the bean tests
 * with seven more brews, so that there are more than the ten newest the dashboard shows, and one
 * of the newest brews belongs to an archived bean.
 */

const DAY_MS = 86_400_000;

export interface DashboardTestSettings extends BeanTestSettings {
  show_archived_brews_on_dashboard: boolean;
}

export type DashboardDataSet = Omit<BeanDataSet, 'SETTINGS'> & {
  SETTINGS: DashboardTestSettings[];
};

/** Days before `BEAN_TEST_NOW` of the brews the dashboard adds to the bean data set. */
const EXTRA_ALPHA_BREW_DAYS = [7, 8, 9, 10, 11, 12];
export const ARCHIVED_BREW_DAYS = 2;

export function createDashboardDataSet(
  settings: Partial<DashboardTestSettings> = {},
): DashboardDataSet {
  const base = createBeanDataSet({ now: BEAN_TEST_NOW });
  const [template] = base.BREWS;
  const uuidOf = (name: string) =>
    base.BEANS.find((bean) => bean.name === name)!.config.uuid;
  const brew = (
    index: number,
    days: number,
    values: Partial<SyntheticBrew>,
  ): SyntheticBrew => {
    const created = Math.floor(
      (BEAN_TEST_NOW.getTime() - days * DAY_MS) / 1000,
    );
    return {
      ...template,
      rating: 0,
      grind_weight: 0,
      bean_weight_in: 0,
      config: {
        ...template.config,
        uuid: `brew-0000-4000-8000-dash${String(index).padStart(8, '0')}`,
        unix_timestamp: created,
        created_at: created * 1000,
      },
      ...values,
    };
  };
  const extra = [
    // Without a weight, so the beans left stay those of the bean tests.
    ...EXTRA_ALPHA_BREW_DAYS.map((days, index) =>
      brew(index + 1, days, { bean: uuidOf(BEANS.alpha) }),
    ),
    brew(EXTRA_ALPHA_BREW_DAYS.length + 1, ARCHIVED_BREW_DAYS, {
      bean: uuidOf(BEANS.archived),
      grind_weight: 15,
    }),
  ];
  return {
    ...base,
    BREWS: [...base.BREWS, ...extra],
    SETTINGS: [
      {
        ...base.SETTINGS[0],
        show_archived_brews_on_dashboard: true,
        ...settings,
      },
    ],
  };
}

/**
 * Starts the app as an installation that holds `data`, with the browser clock at `BEAN_TEST_NOW`,
 * and waits for the dashboard, the page the app opens on.
 */
export async function startOnDashboard(
  page: Page,
  data: object = createDashboardDataSet(),
): Promise<void> {
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, data);
  await page.goto('/');
  await expect(page).toHaveURL(/\/home\/dashboard$/);
  await expect(dashboardHeading(page)).toBeVisible();
}

function dashboard(page: Page): Locator {
  return page.locator('dashboard');
}

/** The heading above the newest brews. */
export function dashboardHeading(page: Page): Locator {
  return dashboard(page).getByRole('heading', {
    name: 'Last brews',
    exact: true,
  });
}

type Counter = 'brews' | 'withoutCoffee' | 'beans' | 'beansLeft';

/**
 * One of the four cards at the top: brews, time without coffee, beans explored and beans left.
 * The card has no role or name of its own, so it is found by its class.
 */
function counterCard(page: Page, counter: Counter): Locator {
  const index = ['brews', 'withoutCoffee', 'beans', 'beansLeft'].indexOf(
    counter,
  );
  return dashboard(page).locator('ion-card.dashboard').nth(index);
}

/** The link of a counter card, named by what the card shows. */
export function dashboardCounter(page: Page, counter: Counter): Locator {
  return counterCard(page, counter).getByRole('link');
}

/** The text of a counter in one line, as a sighted user reads it. */
export async function counterText(
  page: Page,
  counter: Counter,
): Promise<string> {
  const text = await counterCard(page, counter).innerText();
  return text.replace(/\s+/g, ' ').trim();
}

/** The brew cards below "Last brews". */
export function dashboardBrews(page: Page): Locator {
  return dashboard(page).locator('brew-information');
}

/** Each brew card in one line, "28. February 2026 Alpha Filter", from top to bottom. */
export async function dashboardBrewLines(page: Page): Promise<string[]> {
  return (await dashboardBrews(page).allInnerTexts()).map((text) =>
    text.split('\n').slice(0, 4).join(' ').replace(/\s+/g, ' ').trim(),
  );
}
