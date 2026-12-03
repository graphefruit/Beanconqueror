import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { seedFirstBrew } from './support/first-brew';
import {
  expectNoClippedText,
  expectNoHorizontalOverflow,
  expectRowsInset,
  expectTapTargets,
  screenParts,
} from './support/small-screen';

/**
 * The main screens on the smallest supported phone (320×568, iPhone SE 1st gen.) at 200 % text
 * size, in German for the longest texts and in Arabic for right to left (layout projects in
 * playwright.config.ts). Known findings are test.fixme with the finding as reason; remove the
 * fixme together with the fix.
 */

// Apple's minimum; WCAG 2.5.5 asks the same.
const MIN_TARGET = 44;
// The padding of a row in a card (--bq-space-4).
const ROW_INSET = 16;

type Check = 'overflow' | 'text' | 'targets' | 'rows';

interface Screen {
  name: string;
  open: (page: Page) => Promise<void>;
  /** Findings not fixed yet, per check: the test is fixme with this reason. */
  known?: Partial<Record<Check, string>>;
  /** Shows rows in cards (ion-list.bq-rows), whose inset is checked. */
  rows?: boolean;
}

const CARD_MENU =
  'the options button of the cards is 40 px high (60×40), Ionic button default';
const SEARCH_OUTSIDE =
  'the search field of the list toolbar starts past the screen edge (left, right in RTL)';

// Tabs and links by their target, not their text: the texts differ per project language. The app
// always starts on the home tab; a deep link or a later page.goto does not stay where it points.
const tab = (name: string) => async (page: Page) => {
  const button = page.locator(`ion-tab-button[tab=${name}]`);
  await button.click();
  await expect(button).toHaveClass(/tab-selected/);
};

const fromProfile = (path: string, page: string) => async (app: Page) => {
  await tab('profile')(app);
  await app.locator(`app-profile a[href="/home/profile/${path}"]`).click();
  await expect(app.locator(`${page} ion-content`)).toBeVisible();
};

const SCREENS: Screen[] = [
  { name: 'home', open: tab('dashboard'), known: { targets: CARD_MENU } },
  {
    name: 'brew list',
    open: tab('brews'),
    known: { overflow: SEARCH_OUTSIDE, targets: CARD_MENU },
  },
  {
    name: 'bean list',
    open: tab('beans'),
    known: { overflow: SEARCH_OUTSIDE, targets: CARD_MENU },
  },
  {
    name: 'brew form',
    open: async (page) => {
      // eslint-disable-next-line playwright/no-raw-locators -- layout checks measure Ionic containers without a role
      await page.locator('dashboard app-header-button button').click();
      // eslint-disable-next-line playwright/no-raw-locators -- layout checks measure Ionic containers without a role
      await expect(page.locator('ion-modal brew-add')).toBeVisible();
    },
    known: {
      overflow:
        'field labels (e.g. ground coffee) are wider than the screen and cut by the field',
      text: 'the section titles (before, while, after brewing) are cut off at the right',
      targets:
        'graph buttons 66×40, unit selects gr/ml 24–40 px wide, Cancel/Save 40 px high',
    },
  },
  {
    name: 'settings',
    open: fromProfile('settings/allgemein', 'app-settings-group-page'),
  },
  {
    name: 'info',
    open: fromProfile('settings/info', 'app-settings-group-page'),
    rows: true,
  },
  {
    name: 'logs',
    open: async (page) => {
      await fromProfile('settings/info', 'app-settings-group-page')(page);
      // eslint-disable-next-line playwright/no-raw-locators -- the row by its target, not its text
      await page.locator('app-info-help [data-pane-page="logs"]').click();
      // eslint-disable-next-line playwright/no-raw-locators -- layout checks measure Ionic containers without a role
      await expect(page.locator('log ion-content')).toBeVisible();
    },
    rows: true,
  },
  {
    name: 'contact',
    open: async (page) => {
      await fromProfile('settings/info', 'app-settings-group-page')(page);
      // eslint-disable-next-line playwright/no-raw-locators -- the row by its target, not its text
      await page.locator('a[href="/home/profile/info/contact"]').click();
      // eslint-disable-next-line playwright/no-raw-locators -- layout checks measure Ionic containers without a role
      await expect(page.locator('contact ion-content')).toBeVisible();
    },
  },
  {
    name: 'hub with search hits',
    open: async (page) => {
      await tab('profile')(page);
      // eslint-disable-next-line playwright/no-raw-locators -- layout checks measure Ionic containers without a role
      await page.locator('app-profile ion-searchbar input').fill('tara');
      await expect(
        // eslint-disable-next-line playwright/no-raw-locators -- layout checks measure Ionic containers without a role
        page.locator('app-hub-search ion-toggle').first(),
      ).toBeVisible();
    },
  },
  {
    name: 'devices',
    open: fromProfile('settings/geraete', 'app-settings-group-page'),
    rows: true,
  },
  {
    name: 'scale',
    open: async (page) => {
      await fromProfile('settings/geraete', 'app-settings-group-page')(page);
      // eslint-disable-next-line playwright/no-raw-locators -- the row by its target, not its text
      const scale = page.locator(
        'app-settings-group-page [data-pane-page="waage"]',
      );
      await scale.click();
      // eslint-disable-next-line playwright/no-raw-locators -- layout checks measure Ionic containers without a role
      await expect(page.locator('app-device-page ion-content')).toBeVisible();
    },
    rows: true,
  },
  {
    name: 'data',
    open: fromProfile('settings/daten', 'app-settings-group-page'),
    rows: true,
  },
];

// A fixed date keeps dates and the seasonal cards of the home screen the same on every run.
const NOW = new Date('2026-09-23T10:30:00+02:00');

for (const screen of SCREENS) {
  test.describe(screen.name, () => {
    test.beforeEach(async ({ page, appLanguage }) => {
      await page.clock.setFixedTime(NOW);
      await seedFirstBrew(page, NOW, (data) => {
        data.SETTINGS[0].language = appLanguage;
      });
      await page.goto('/');
      // eslint-disable-next-line playwright/no-raw-locators -- layout checks measure Ionic containers without a role
      await expect(page.locator('html')).toHaveAttribute(
        'lang',
        appLanguage.replace('_', '-'),
      );
      // eslint-disable-next-line playwright/no-raw-locators -- layout checks measure Ionic containers without a role
      await expect(page.locator('ion-tab-bar')).toBeVisible();
      await screen.open(page);
    });

    // A known finding declares the test as fixme, so its start is skipped too.
    const check = (
      kind: Check,
      title: string,
      body: (page: Page) => Promise<void>,
    ) => {
      const reason = screen.known?.[kind];
      if (reason) {
        test.fixme(
          title,
          { annotation: { type: 'fixme', description: reason } },
          () => {},
        );
      } else {
        test(title, ({ page }) => body(page));
      }
    };

    check('overflow', 'does not scroll sideways', expectNoHorizontalOverflow);

    check('text', 'shows its texts whole', async (page) => {
      for (const part of await screenParts(page)) {
        await expectNoClippedText(part);
      }
    });

    check('targets', `has tap targets of at least ${MIN_TARGET} px`, (page) =>
      expectTapTargets(page, MIN_TARGET),
    );

    if (screen.rows) {
      check('rows', 'keeps the rows of its cards off the card edge', (page) =>
        expectRowsInset(page, ROW_INSET),
      );
    }
  });
}
