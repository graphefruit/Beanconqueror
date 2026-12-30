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
 * with seven more brews, so that there are more than the three newest Home shows, and one of the
 * newest brews belongs to an archived bean.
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
 * and waits for Home, the page the app opens on.
 */
export async function startOnDashboard(
  page: Page,
  data: object = createDashboardDataSet(),
): Promise<void> {
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, data);
  await page.goto('/');
  await expect(page).toHaveURL(/\/home\/dashboard$/);
  await expect(homeHeading(page)).toBeVisible();
}

function dashboard(page: Page): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- the page of the tab, as long as Ionic keeps it in its stack
  return page.locator('dashboard');
}

/** The title of Home. */
export function homeHeading(page: Page): Locator {
  return dashboard(page).getByRole('heading', {
    level: 1,
    name: 'Home',
    exact: true,
  });
}

/** A block of Home by its heading: "Repeat", "Last brews", "Almost empty", "Statistics". */
export function homeBlock(page: Page, name: string): Locator {
  return dashboard(page).getByRole('region', { name, exact: true });
}

/** The cards below "Last brews". */
export function dashboardBrews(page: Page): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- a card is a group of buttons without a role of its own
  return homeBlock(page, 'Last brews').locator('app-brew-card');
}

/** The card of the brew `uuid` below "Last brews". */
export function dashboardBrew(page: Page, uuid: string): Locator {
  return homeBlock(page, 'Last brews').locator(
    `app-brew-card[data-brew="${uuid}"]`,
  );
}

/** The uuids of the brews below "Last brews", from top to bottom. */
export function dashboardBrewUuids(page: Page): Promise<string[]> {
  return dashboardBrews(page).evaluateAll((cards) =>
    cards.map((card) => card.getAttribute('data-brew') ?? ''),
  );
}

/** The link below "Last brews" that names the count of all brews, "All 7,000 brews". */
export function homeBrewCount(page: Page, brews: number): Locator {
  return homeBlock(page, 'Last brews').getByRole('link', {
    name: `All ${brews.toLocaleString('en-US')} brews`,
    exact: true,
  });
}

/** The rows of "Repeat", each one button named "Repeat: V60, …". */
export function repeatRows(page: Page): Locator {
  return homeBlock(page, 'Repeat').getByRole('button', { name: /^Repeat: / });
}

/** The one card of the statistics block, a link named with its figures. */
export function homeFigures(page: Page): Locator {
  return homeBlock(page, 'Statistics').getByRole('link', {
    name: /^Open statistics, /,
  });
}

/** What Home shows without a brew: its title, the steps still missing and one button. */
export function homeEmptyState(page: Page): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- the empty state has no role; its button shares the name of the floating one
  return dashboard(page).locator('app-empty-state');
}
