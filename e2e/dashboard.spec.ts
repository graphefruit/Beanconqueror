import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { BEANS } from './support/bean-data';
import {
  BEAN_TEST_NOW,
  beanAction,
  dialogsClosed,
  openBeansTab,
} from './support/beans';
import { expectBrewFormOpen, saveBrew, tapAddBrew } from './support/brew-form';
import {
  brewCardHeart,
  openBrewCard,
  openCardSheet,
} from './support/brew-list';
import {
  createDashboardDataSet,
  dashboardBrew,
  dashboardBrews,
  dashboardBrewUuids,
  homeBlock,
  homeBrewCount,
  homeEmptyState,
  homeFigures,
  repeatRows,
  startOnDashboard,
  type DashboardDataSet,
} from './support/dashboard';
import { currentMainNavItem } from './support/navigation';
import { chooseRange, statisticScreen } from './support/statistics';
import { readStoredValue } from './support/stored-values';
import { toast } from './support/toast';
import { NEW_BREW } from './tools/new-brew';

/**
 * The Home tab: the method to repeat, the three newest brews, the beans almost
 * empty, the figures that open the statistics, the page without a brew and the
 * hints on the tab bar, and how the page follows changes made on it and
 * elsewhere.
 */

const BREW = 'brew-0000-4000-8000-';

/** The three newest brews of the data set, archived ones included. */
const NEWEST_THREE = [
  // 28 February, "Alpha Filter".
  `${BREW}000000000002`,
  // 27 February, of the archived bean "Iota Archiv".
  `${BREW}dash00000007`,
  // 26 February, "Alpha Filter".
  `${BREW}000000000001`,
];

/** Without archived brews: 28 and 26 February, then 25 February, "Delta Minus". */
const NEWEST_CURRENT = [
  `${BREW}000000000002`,
  `${BREW}000000000001`,
  `${BREW}000000000005`,
];

/**
 * Six brews since Monday, the newest one day old; seven open beans with
 * 213.5 + 1000 + 20 + 10 + 200 g left, an overused bag counts as empty; frozen
 * 3 x 80 + 250 g.
 */
const FIGURES =
  'Open statistics, This week 6 brews, Last coffee 1 day ago, Stock 7 beans, 1.4 kilograms, 490 g frozen';

function tabBar(page: Page) {
  return page.getByRole('navigation').filter({ visible: true });
}

async function backToDashboard(page: Page): Promise<void> {
  await page
    .getByRole('banner')
    .getByRole('button', { name: 'Back to Home' })
    .filter({ visible: true })
    .click();
  await expect(page).toHaveURL(/\/home\/dashboard$/);
}

test('the blocks of Home: repeat, the three newest brews, almost empty and the figures', async ({
  page,
}) => {
  await startOnDashboard(page);

  // One method, so one row: its newest brew.
  await expect(repeatRows(page)).toHaveCount(1);
  await expect(repeatRows(page)).toHaveAccessibleName(
    /^Repeat: V60, .+, Alpha Filter$/,
  );

  // Newest first; the brew of an archived bean is among them.
  await expect.poll(() => dashboardBrewUuids(page)).toEqual(NEWEST_THREE);
  await expect(homeBrewCount(page, 14)).toHaveAttribute('href', '/home/brews');

  // Only the empty bag of "Delta Minus" has a quarter or less left.
  const low = homeBlock(page, 'Almost empty');
  // eslint-disable-next-line playwright/no-raw-locators -- a bean card has no role of its own
  await expect(low.locator('app-bean-card')).toHaveCount(1);
  await expect(low).toContainText(BEANS.overused);
  // "Beans ›" only from three such beans.
  await expect(low.getByRole('link')).toHaveCount(0);

  await expect(homeFigures(page)).toHaveAccessibleName(FIGURES);
  await expect(homeFigures(page)).toHaveAttribute(
    'href',
    '/home/dashboard/statistic',
  );
  await expect(
    page.getByRole('link', { name: 'Customize Home', exact: true }),
  ).toBeVisible();
});

test('without archived brews in Customize Home the last brews fill up with older ones', async ({
  page,
}) => {
  await startOnDashboard(page);
  await expect.poll(() => dashboardBrewUuids(page)).toEqual(NEWEST_THREE);

  await page.getByRole('link', { name: 'Customize Home', exact: true }).click();
  await expect(page).toHaveURL(/\/home\/dashboard\/customize$/);
  const archived = page.getByRole('switch', { name: 'Show archived brews' });
  await expect(archived).toBeChecked();
  await archived.click();
  await expect(archived).not.toBeChecked();
  await expect
    .poll(
      async () =>
        (
          await readStoredValue<
            { show_archived_brews_on_dashboard: boolean }[]
          >(page, 'SETTINGS')
        )?.[0]?.show_archived_brews_on_dashboard,
    )
    .toBe(false);
  await backToDashboard(page);

  await expect.poll(() => dashboardBrewUuids(page)).toEqual(NEWEST_CURRENT);
  // The figures still count every brew.
  await expect(homeFigures(page)).toHaveAccessibleName(FIGURES);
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

  await expect(homeFigures(page)).toHaveAccessibleName(
    /^Open statistics, This week 1 brew, Last coffee 3 hours ago, /,
  );
  await expect.poll(() => dashboardBrewUuids(page)).toEqual([brew.config.uuid]);
  // All brews are on Home: no link to the list.
  await expect(homeBlock(page, 'Last brews').getByRole('link')).toHaveCount(0);
  await expect(repeatRows(page)).toHaveCount(1);
});

test('a new installation leads through the steps still missing, and the tab bar hints at them', async ({
  page,
}) => {
  const data = createDashboardDataSet();
  await startOnDashboard(page, {
    ...data,
    BEANS: [],
    BREWS: [],
    MILL: [],
  });

  const empty = homeEmptyState(page);
  await expect(
    empty.getByRole('heading', { level: 2, name: 'No brew yet.' }),
  ).toBeVisible();
  await expect(empty).toContainText('Still missing: Bean and Grinder');
  await expect(homeBlock(page, 'Last brews')).toHaveCount(0);
  await expect(dashboardBrews(page)).toHaveCount(0);

  await expect(
    tabBar(page).getByRole('tab', { name: 'Beans, no available bean' }),
  ).toBeVisible();
  await expect(
    tabBar(page).getByRole('tab', {
      name: 'Profile, a preparation or grinder is missing',
    }),
  ).toBeVisible();
  await expect(tabBar(page).locator('ion-badge')).toHaveCount(2);

  // The first step still missing is the bean.
  await empty.getByRole('button', { name: 'Set up', exact: true }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Add bean' }),
  ).toBeVisible();
});

test('without a brew but with all a brew needs, the empty Home starts a new brew', async ({
  page,
}) => {
  await startOnDashboard(page, { ...createDashboardDataSet(), BREWS: [] });

  const empty = homeEmptyState(page);
  await expect(
    empty.getByRole('heading', { level: 2, name: 'No brew yet.' }),
  ).toBeVisible();
  await empty.getByRole('button', { name: 'New brew', exact: true }).click();
  await expectBrewFormOpen(page);
});

test.describe('with the largest text on the smallest phone', () => {
  test.use({ textSize: '200%', viewport: { width: 320, height: 568 } });

  test('"+" names the open bean that a brew needs, and one tap leads there', async ({
    page,
  }) => {
    const data = createDashboardDataSet();
    for (const bean of data.BEANS) {
      bean.finished = true;
    }
    await startOnDashboard(page, data);

    await tapAddBrew(page);
    // The form that is built anew opens, and leads there by its first row.
    const question = page.getByRole('alertdialog', {
      name: /^Still missing: Bean/,
    });
    // Longer than the screen, so its button has to be scrolled to.
    await (
      NEW_BREW
        ? page.getByRole('button', { name: 'Add a bean' })
        : question.getByRole('button', { name: 'Add bean' })
    ).click();

    await expect(
      page.getByRole('heading', { level: 1, name: 'Add bean' }),
    ).toBeVisible();
  });
});

test('the tab bar and Home follow the archiving of the last available bean', async ({
  page,
}) => {
  const data = createDashboardDataSet();
  for (const bean of data.BEANS) {
    bean.finished = bean.name !== BEANS.alpha;
  }
  await startOnDashboard(page, data);
  await expect(tabBar(page).locator('ion-badge')).toHaveCount(0);
  await expect(homeFigures(page)).toHaveAccessibleName(
    /, Stock 1 bean, 0\.2 kilograms$/,
  );
  await expect(repeatRows(page)).toHaveAccessibleName(
    /^Repeat: V60, .+, Alpha Filter$/,
  );

  await openBeansTab(page);
  await beanAction(page, BEANS.alpha, 'Archive');
  await expect(
    page.getByRole('heading', { name: `Archive “${BEANS.alpha}”?` }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Archive', exact: true }).click();
  await expect(toast(page, `“${BEANS.alpha}” archived`)).toBeVisible();
  await dialogsClosed(page);

  await expect(
    tabBar(page).getByRole('tab', { name: 'Beans, no available bean' }),
  ).toBeVisible();
  await expect(tabBar(page).locator('ion-badge')).toHaveCount(1);

  await tabBar(page).getByRole('tab', { name: 'Home', exact: true }).click();
  await expect(homeFigures(page)).toHaveAccessibleName(
    /, Stock 0 beans, 0 kilograms$/,
  );
  // The row says that the bean of the brew has to be chosen anew.
  await expect(repeatRows(page)).toHaveAccessibleName(
    /, Alpha Filter archived, choose the bean anew$/,
  );
  // All brews are now archived ones; they stay on Home.
  await expect.poll(() => dashboardBrewUuids(page)).toEqual(NEWEST_THREE);
});

test('Home follows a favourite, a repeated and a deleted brew, and stays after the save', async ({
  page,
}) => {
  await startOnDashboard(page);
  const newest = dashboardBrew(page, NEWEST_THREE[0]);

  await openBrewCard(newest);
  await brewCardHeart(newest).click();
  await expect(toast(page, 'Favourite added')).toBeVisible();
  await expect(brewCardHeart(newest)).toHaveAttribute('aria-pressed', 'true');

  await repeatRows(page).click();
  await expectBrewFormOpen(page);
  await saveBrew(page);
  await expect(page).toHaveURL(/\/home\/dashboard$/);
  await expect(currentMainNavItem(page, 'Home')).toBeVisible();
  await expect
    .poll(async () => (await readStoredValue<unknown[]>(page, 'BREWS'))?.length)
    .toBe(15);
  await expect
    .poll(async () => (await dashboardBrewUuids(page)).slice(1))
    .toEqual(NEWEST_THREE.slice(0, 2));
  const [repeated] = await dashboardBrewUuids(page);
  expect(NEWEST_THREE).not.toContain(repeated);
  await expect(homeFigures(page)).toHaveAccessibleName(
    /^Open statistics, This week 7 brews, Last coffee \d+ minutes? ago, /,
  );
  await expect(homeBrewCount(page, 15)).toBeVisible();

  await openCardSheet(dashboardBrew(page, repeated));
  await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Yes' })
    .click();
  await dialogsClosed(page);
  await expect.poll(() => dashboardBrewUuids(page)).toEqual(NEWEST_THREE);
  await expect(homeFigures(page)).toHaveAccessibleName(FIGURES);
  expect((await readStoredValue<unknown[]>(page, 'BREWS'))?.length).toBe(14);
});

test('a period chosen in the statistics leaves the figures of Home on this week', async ({
  page,
}) => {
  await startOnDashboard(page);
  await homeFigures(page).click();
  await expect(page).toHaveURL(/\/home\/dashboard\/statistic$/);
  await chooseRange(statisticScreen(page, 'overview'), 'Last month');
  await backToDashboard(page);

  // February holds 12 of the 14 brews; Home still shows the week and the stock.
  await expect(homeFigures(page)).toHaveAccessibleName(FIGURES);
  await expect.poll(() => dashboardBrewUuids(page)).toEqual(NEWEST_THREE);
});
