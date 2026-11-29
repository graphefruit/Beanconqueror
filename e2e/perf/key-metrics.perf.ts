import { test, type Page, type TestInfo } from '@playwright/test';

import {
  generateDataSet,
  type SyntheticDataSet,
} from '../support/synthetic-data';
import {
  installPerfObserver,
  measureMachineLoad,
  report,
  seedDatabase,
  throttleCpu,
  waitUntilSettled,
  type Expected,
} from './perf';

/**
 * Key figures that compare app versions (see DEVELOPING.md, "Comparing versions"): start, opening
 * the brew form for a new and for an existing brew, and opening each page, with 7,000, 15,000
 * and 30,000 brews. No budgets, only `PERF` lines. The flows run against the relaunch and
 * against 8.8.2 (`PERF_WWW` serves another build): pages and elements are found by component
 * selectors and texts both versions share, and each value runs from the tap that opens the page
 * until it is shown and the main thread is quiet. 8.8.2 opens Water, Statistics and Settings
 * from the side menu instead of the Profile tab; the tap on the menu entry starts the time there.
 *
 * Plain Playwright test, not the harness of `../fixtures`: its guards (console errors, native
 * boundary) are written for the relaunch and would fail or slow 8.8.2 differently.
 */

const TIERS = process.env.PERF_TIERS?.split(',').map(Number) ?? [
  7_000, 15_000, 30_000,
];

const END_DATE = new Date(new Date().setUTCHours(0, 0, 0, 0));

const dataSets = new Map<number, SyntheticDataSet>();
function dataSet(tier: number): SyntheticDataSet {
  let data = dataSets.get(tier);
  if (!data) {
    const base = generateDataSet({ brews: tier, endDate: END_DATE });
    // Water is an opt-in section: listed in the profile or menu only when switched on.
    data = {
      ...base,
      SETTINGS: [{ ...base.SETTINGS[0], show_water_section: true }],
    };
    dataSets.set(tier, data);
  }
  return data;
}

type PageName =
  | 'brews'
  | 'beans'
  | 'preparations'
  | 'mills'
  | 'water'
  | 'statistics'
  | 'settings'
  | 'profile';

/**
 * How each page is reached and what shows that it is open. `tab`: a tab of its own in the
 * version; `profile`: the Profile hub entry of the relaunch; `menu`: the side menu entry of 8.8.2.
 */
const PAGES: Record<
  PageName,
  {
    tab?: string;
    profile?: RegExp;
    menu?: string;
    content: (tier: number) => Expected;
  }
> = {
  brews: {
    tab: 'brews',
    content: () => ({ selector: 'brew brew-information' }),
  },
  beans: {
    tab: 'beans',
    content: () => ({ selector: 'beans bean-information' }),
  },
  preparations: {
    tab: 'preparations',
    profile: /^Preparation methods/,
    content: () => ({ selector: 'preparation preparation-information-card' }),
  },
  mills: {
    tab: 'mills',
    profile: /^Grinders/,
    content: () => ({ selector: 'mill mill-information-card' }),
  },
  water: {
    profile: /^Water/,
    menu: 'Water',
    content: () => ({ selector: 'app-water water-information-card' }),
  },
  statistics: {
    profile: /^Statistics/,
    menu: 'Statistics',
    content: (tier) => ({
      selector: 'statistic ion-card-header',
      text: tier.toLocaleString('en-US'),
    }),
  },
  settings: {
    profile: /^Settings/,
    menu: 'Settings',
    content: () => ({ selector: 'settings ion-item' }),
  },
  profile: {
    tab: 'profile',
    content: () => ({ selector: 'app-profile ion-item' }),
  },
};

/** The relaunch has a Profile tab; 8.8.2 has a side menu instead. */
async function hasProfileTab(page: Page): Promise<boolean> {
  return (await page.locator('ion-tab-button[tab="profile"]').count()) > 0;
}

/** Seeds the database, throttles the CPU and starts the app until the home screen is interactive. */
async function startWithData(page: Page, tier: number, testInfo: TestInfo) {
  await measureMachineLoad(testInfo, 'before');
  // As in the e2e harness: nothing leaves the app origin, for both versions alike.
  const origin = new URL(testInfo.project.use.baseURL!).origin;
  await page
    .context()
    .route('**/*', (route) =>
      route.request().url().startsWith(origin) ||
      !/^https?:/.test(route.request().url())
        ? route.continue()
        : route.abort('blockedbyclient'),
    );
  page.on('pageerror', (error) =>
    console.log(
      `PERF-WARNING pageerror in "${testInfo.title}": ${error.message}`,
    ),
  );
  await installPerfObserver(page);
  await seedDatabase(page, dataSet(tier));
  await throttleCpu(page);
  await page.goto('/');
  // Relaunch: `.card-title-text`; 8.8.2: `ion-card-title` of the dashboard.
  return waitUntilSettled(
    page,
    {
      selector: 'dashboard .card-title-text, dashboard ion-card-title',
      text: String(tier),
    },
    'navigation',
  );
}

/** A tab button of the main tab bar, by its route (the same in both versions). */
function tab(page: Page, name: string) {
  return page.locator(`ion-tab-button[tab="${name}"]`);
}

/**
 * Taps the way to `name` up to its last step and waits until that step has settled, so the last
 * tap starts on a quiet main thread; returns the last step's locator.
 */
async function wayTo(page: Page, name: PageName) {
  const target = PAGES[name];
  if (await hasProfileTab(page)) {
    if (target.profile) {
      await tab(page, 'profile').click();
      await waitUntilSettled(page, PAGES.profile.content(0), 'input');
      return page
        .locator('app-profile')
        .getByRole('link', { name: target.profile });
    }
  } else if (target.menu) {
    await page
      .locator('ion-menu-button')
      .filter({ visible: true })
      .first()
      .click();
    await waitUntilSettled(page, { selector: 'ion-menu ion-item' }, 'input');
    return page
      .locator('ion-menu ion-item')
      .filter({ hasText: new RegExp(`^\\s*${target.menu}\\s*$`) });
  }
  if (!target.tab) {
    throw new Error(`no way to ${name} in this version`);
  }
  return tab(page, target.tab);
}

for (const tier of TIERS) {
  test.describe(`${tier} brews`, () => {
    test('start until the home screen is interactive', async ({
      page,
    }, testInfo) => {
      const start = await startWithData(page, tier, testInfo);
      await measureMachineLoad(testInfo, 'after');
      report(testInfo, tier, 'key start', { ...start });
    });

    test('brew form for a new brew', async ({ page }, testInfo) => {
      await startWithData(page, tier, testInfo);
      await page
        .getByRole('button', { name: 'Add brew' })
        .filter({ visible: true })
        .click();
      const form = await waitUntilSettled(
        page,
        { selector: 'brew-add brew-brewing' },
        'input',
      );
      await measureMachineLoad(testInfo, 'after');
      report(testInfo, tier, 'key brew add', { ...form });
    });

    test('brew form for an existing brew', async ({ page }, testInfo) => {
      await startWithData(page, tier, testInfo);
      await tab(page, 'brews').click();
      await waitUntilSettled(page, PAGES.brews.content(tier), 'input');
      // 8.8.2: "Brew options"; relaunch: "Options for the brew of …".
      await page
        .locator('brew brew-information')
        .filter({ visible: true })
        .first()
        .getByRole('button', { name: /options/i })
        .click();
      const edit = page.getByRole('button', { name: 'Edit', exact: true });
      await edit.click({ trial: true });
      await waitUntilSettled(page, { selector: 'ion-modal' }, 'input');
      await edit.click();
      const form = await waitUntilSettled(
        page,
        { selector: 'brew-edit brew-brewing' },
        'input',
      );
      await measureMachineLoad(testInfo, 'after');
      report(testInfo, tier, 'key brew edit', { ...form });
    });

    for (const name of Object.keys(PAGES) as PageName[]) {
      test(`page ${name} opens`, async ({ page }, testInfo) => {
        await startWithData(page, tier, testInfo);
        test.skip(
          name === 'profile' && !(await hasProfileTab(page)),
          'this version has no Profile tab',
        );
        await (await wayTo(page, name)).click();
        const opened = await waitUntilSettled(
          page,
          PAGES[name].content(tier),
          'input',
        );
        await measureMachineLoad(testInfo, 'after');
        report(testInfo, tier, `key page ${name}`, { ...opened });
      });
    }
  });
}
