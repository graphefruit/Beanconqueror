import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { BEANS } from './support/bean-data';
import {
  BEAN_TEST_NOW,
  beanAction,
  dialogsClosed,
  openBeansTab,
} from './support/beans';
import { brewField, saveBrew } from './support/brew-form';
import {
  counterText,
  createDashboardDataSet,
  dashboardBrewLines,
  dashboardBrews,
  dashboardCounter,
  dashboardHeading,
  startOnDashboard,
  type DashboardDataSet,
} from './support/dashboard';
import { readStoredValue } from './support/stored-values';
import { toast } from './support/toast';

/**
 * Characterization of the Home tab as it works today: the four counters, the ten newest brews,
 * the hints on the tab bar, and how the page follows changes made on it and elsewhere.
 */

/** The ten newest brews of the data set, archived ones included. */
const NEWEST_TEN = [
  '28. February 2026 Alpha Filter',
  '27. February 2026 Iota Archiv',
  '26. February 2026 Alpha Filter',
  '25. February 2026 Delta Minus',
  '24. February 2026 Delta Minus',
  '23. February 2026 Delta Minus',
  '22. February 2026 Alpha Filter',
  '21. February 2026 Alpha Filter',
  '20. February 2026 Alpha Filter',
  '19. February 2026 Alpha Filter',
];

const NEWEST_OPTIONS =
  /^Options for the brew of 28\.02\.2026 \d\d:\d\d, Alpha Filter$/;

function tabBar(page: Page) {
  return page.getByRole('navigation').filter({ visible: true });
}

async function backToDashboard(page: Page): Promise<void> {
  await page
    .getByRole('banner')
    .filter({ hasText: 'Statistics' })
    .getByRole('button', { name: 'back' })
    .click();
  await expect(page).toHaveURL(/\/home\/dashboard$/);
}

test('the counters, the beans left and the ten newest brews', async ({
  page,
}) => {
  await startOnDashboard(page);

  // 14 brews, the newest one day old; 11 beans, the three frozen portions of one bag count once.
  await expect(dashboardCounter(page, 'brews')).toHaveAccessibleName(
    '14 Brews',
  );
  await expect(dashboardCounter(page, 'withoutCoffee')).toHaveAccessibleName(
    '1 Day without coffee',
  );
  await expect(dashboardCounter(page, 'beans')).toHaveAccessibleName(
    '11 Beans explored',
  );
  // Available beans: what is left of each bag, an overused bag counts below zero
  // (213.5 + 1000 - 20 + 20 + 10 + 200 g). Frozen: 3 x 80 + 250 g.
  await expect(dashboardCounter(page, 'beansLeft')).toHaveAccessibleName(
    'Not frozen 1.42 kg Frozen 490 g Beans available',
  );
  expect(await counterText(page, 'beansLeft')).toBe(
    '1.42 kg 490 g Beans available',
  );

  // The counters lead to the lists and the statistics.
  for (const [counter, url] of [
    ['brews', '/home/brews'],
    ['withoutCoffee', '/home/dashboard/statistic'],
    ['beans', '/home/beans'],
    ['beansLeft', '/home/beans'],
  ] as const) {
    await expect(dashboardCounter(page, counter)).toHaveAttribute('href', url);
  }

  await expect(dashboardHeading(page)).toBeVisible();
  // Newest first; the brew of an archived bean is shown, with a mark instead of its options.
  await expect.poll(() => dashboardBrewLines(page)).toEqual(NEWEST_TEN);
  const archived = dashboardBrews(page).nth(1);
  await expect(archived.getByText('Archived brew')).toBeAttached();
  await expect(archived.getByRole('button', { name: /^Options/ })).toHaveCount(
    0,
  );
  await expect(
    dashboardBrews(page).first().getByRole('button', { name: NEWEST_OPTIONS }),
  ).toBeVisible();
});

test('without archived brews the list fills up with older ones', async ({
  page,
}) => {
  await startOnDashboard(
    page,
    createDashboardDataSet({ show_archived_brews_on_dashboard: false }),
  );

  await expect
    .poll(() => dashboardBrewLines(page))
    .toEqual([
      ...NEWEST_TEN.filter((line) => !line.includes(BEANS.archived)),
      '18. February 2026 Alpha Filter',
    ]);
  // The counters still count every brew.
  await expect(dashboardCounter(page, 'brews')).toHaveAccessibleName(
    '14 Brews',
  );
});

test('beans left below one kilogram are shown in grams, without frozen beans when freezing is off', async ({
  page,
}) => {
  const data = createDashboardDataSet({ freeze_coffee_beans: false });
  data.BEANS.find((bean) => bean.name === BEANS.blend)!.weight = 0;
  await startOnDashboard(page, data);

  await expect(dashboardCounter(page, 'beansLeft')).toHaveAccessibleName(
    '423.5 g Beans available',
  );
});

test('a single brew a few hours ago', async ({ page }) => {
  const data = createDashboardDataSet();
  const [brew] = data.BREWS;
  const created = Math.floor(BEAN_TEST_NOW.getTime() / 1000) - 3 * 3600;
  const single: DashboardDataSet = {
    ...data,
    BREWS: [
      {
        ...brew,
        config: {
          ...brew.config,
          unix_timestamp: created,
          created_at: created * 1000,
        },
      },
    ],
  };
  await startOnDashboard(page, single);

  await expect(dashboardCounter(page, 'brews')).toHaveAccessibleName('1 Brew');
  await expect(dashboardCounter(page, 'withoutCoffee')).toHaveAccessibleName(
    '3 hours without coffee',
  );
  await expect
    .poll(() => dashboardBrewLines(page))
    .toEqual(['01. March 2026 Alpha Filter']);
});

test('a new installation shows empty counters, no brews and the hints on the tab bar', async ({
  page,
}) => {
  const data = createDashboardDataSet();
  await startOnDashboard(page, {
    ...data,
    BEANS: [],
    BREWS: [],
    MILL: [],
  });

  await expect(dashboardCounter(page, 'brews')).toHaveAccessibleName('0 Brews');
  // Without a brew the time since the last one is zero days.
  await expect(dashboardCounter(page, 'withoutCoffee')).toHaveAccessibleName(
    '0 Days without coffee',
  );
  await expect(dashboardCounter(page, 'beans')).toHaveAccessibleName(
    '0 Beans explored',
  );
  await expect(dashboardCounter(page, 'beansLeft')).toHaveAccessibleName(
    'Not frozen 0 g Frozen 0 g Beans available',
  );
  await expect(dashboardBrews(page)).toHaveCount(0);
  await expect(
    page.locator('dashboard').getByText('No brews added yet'),
  ).toBeVisible();

  await expect(
    tabBar(page).getByRole('tab', { name: 'Beans, no available bean' }),
  ).toBeVisible();
  await expect(
    tabBar(page).getByRole('tab', {
      name: 'Profile, a preparation method or grinder is missing',
    }),
  ).toBeVisible();
  await expect(tabBar(page).locator('ion-badge')).toHaveCount(2);
});

test('the tab bar and the counters follow the archiving of the last available bean', async ({
  page,
}) => {
  const data = createDashboardDataSet();
  for (const bean of data.BEANS) {
    bean.finished = bean.name !== BEANS.alpha;
  }
  await startOnDashboard(page, data);
  await expect(tabBar(page).locator('ion-badge')).toHaveCount(0);
  await expect(dashboardCounter(page, 'beansLeft')).toHaveAccessibleName(
    'Not frozen 213.5 g Frozen 0 g Beans available',
  );

  await openBeansTab(page);
  await beanAction(page, BEANS.alpha, 'Archive');
  await page.getByRole('button', { name: 'Archive', exact: true }).click();
  await expect(toast(page, 'Bean has been archived')).toBeVisible();
  await dialogsClosed(page);

  await expect(
    tabBar(page).getByRole('tab', { name: 'Beans, no available bean' }),
  ).toBeVisible();
  await expect(tabBar(page).locator('ion-badge')).toHaveCount(1);

  await tabBar(page).getByRole('tab', { name: 'Home', exact: true }).click();
  await expect(dashboardCounter(page, 'beansLeft')).toHaveAccessibleName(
    'Not frozen 0 g Frozen 0 g Beans available',
  );
  // All brews are now archived ones; they stay on the dashboard.
  await expect.poll(() => dashboardBrewLines(page)).toEqual(NEWEST_TEN);
  await expect(
    dashboardBrews(page).getByRole('button', { name: /^Options/ }),
  ).toHaveCount(0);
});

test('the list follows a favourite, a deleted and a repeated brew', async ({
  page,
}) => {
  await startOnDashboard(page);
  const newest = dashboardBrews(page).first();

  await newest.getByRole('button', { name: NEWEST_OPTIONS }).click();
  await page.getByRole('button', { name: 'Favourite', exact: true }).click();
  await dialogsClosed(page);
  await expect(
    newest.getByRole('heading', { level: 3, name: 'Favourite Alpha Filter' }),
  ).toBeVisible();

  await newest.getByRole('button', { name: NEWEST_OPTIONS }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Yes' })
    .click();
  await dialogsClosed(page);
  await expect(dashboardCounter(page, 'brews')).toHaveAccessibleName(
    '13 Brews',
  );
  await expect(dashboardCounter(page, 'withoutCoffee')).toHaveAccessibleName(
    '2 Days without coffee',
  );
  await expect
    .poll(() => dashboardBrewLines(page))
    .toEqual([...NEWEST_TEN.slice(1), '18. February 2026 Alpha Filter']);

  // The newest is now the brew of the archived bean, which has no options; repeat the next one.
  await dashboardBrews(page)
    .nth(1)
    .getByRole('button', { name: /^Options for the brew of 26\.02\.2026 / })
    .click();
  await page.getByRole('button', { name: 'Repeat', exact: true }).click();
  await expect(brewField(page, 'Creation Date')).toBeVisible();
  await saveBrew(page);
  await expect(dashboardCounter(page, 'brews')).toHaveAccessibleName(
    '14 Brews',
  );
  await expect(dashboardCounter(page, 'withoutCoffee')).toHaveAccessibleName(
    /^\d+ minutes? without coffee$/,
  );
  await expect
    .poll(() => dashboardBrewLines(page))
    .toEqual(['01. March 2026 Alpha Filter', ...NEWEST_TEN.slice(1)]);
  expect((await readStoredValue<unknown[]>(page, 'BREWS'))?.length).toBe(14);
});

test('a period chosen in the statistics carries over to the counters of the dashboard', async ({
  page,
}) => {
  await startOnDashboard(page);
  await dashboardCounter(page, 'withoutCoffee').click();
  await expect(page).toHaveURL(/\/home\/dashboard\/statistic$/);
  // The segment button lies over its inner tab, as in a11y-texts.spec.ts.
  const lastMonth = page.getByRole('tab', { name: 'Last month', exact: true });
  await page.locator('ion-segment-button[value="LAST_MONTH"]').click();
  await expect(lastMonth).toHaveAttribute('aria-selected', 'true');
  await backToDashboard(page);

  // Today's behaviour (an open question): the dashboard counts the brews and beans of February
  // only, as long as the statistics are not opened again. The time without coffee and the list
  // do not change.
  await expect(dashboardCounter(page, 'brews')).toHaveAccessibleName(
    '12 Brews',
  );
  await expect(dashboardCounter(page, 'beans')).toHaveAccessibleName(
    '0 Beans explored',
  );
  await expect(dashboardCounter(page, 'withoutCoffee')).toHaveAccessibleName(
    '1 Day without coffee',
  );
  await expect.poll(() => dashboardBrewLines(page)).toEqual(NEWEST_TEN);

  // Opening the statistics sets the period back to all time.
  await dashboardCounter(page, 'withoutCoffee').click();
  await expect(page).toHaveURL(/\/home\/dashboard\/statistic$/);
  await backToDashboard(page);
  await expect(dashboardCounter(page, 'brews')).toHaveAccessibleName(
    '14 Brews',
  );
  await expect(dashboardCounter(page, 'beans')).toHaveAccessibleName(
    '11 Beans explored',
  );
});
