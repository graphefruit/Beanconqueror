import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { BREW_FORM } from './support/brew-form';
import { seedFirstBrew } from './support/first-brew';
import type { FirstBrewData } from './support/first-brew';
import type { StoredSettings } from './support/settings';
import {
  expectLinkSymbolsAfterText,
  expectNoClippedText,
  expectNoHorizontalOverflow,
  expectNoHyphenation,
  expectOneLine,
  expectRowsInset,
  expectSteppersApart,
  expectTapTargets,
  expectUncut,
  frontPage,
  screenParts,
} from './support/small-screen';

/**
 * The main screens on the smallest supported phone (320×568, iPhone SE 1st gen.) at 200 % text
 * size, in German for the longest texts and in Persian for right to left (layout projects in
 * playwright.config.ts). Known findings are test.fixme with the finding as reason; remove the
 * fixme together with the fix.
 */

// Apple's minimum; WCAG 2.5.5 asks the same.
const MIN_TARGET = 44;
// The padding of a row in a card (--bq-card-pad).
const ROW_INSET = 12;

type Check =
  | 'overflow'
  | 'text'
  | 'targets'
  | 'rows'
  | 'steppers'
  | 'links'
  | 'oneLine'
  | 'hyphens'
  | 'uncut';

interface Screen {
  name: string;
  open: (page: Page) => Promise<void>;
  /** Findings not fixed yet, per check: the test is fixme with this reason. */
  known?: Partial<Record<Check, string>>;
  /** Shows rows in cards (ion-list.bq-rows), whose inset is checked. */
  rows?: boolean;
  /** Shows steppers, whose buttons and value must not lie on each other. */
  steppers?: boolean;
  /** Shows links with a symbol after their text, which must follow the last word. */
  links?: boolean;
  /** Adds to the stored data before the start. */
  seed?: (data: FirstBrewData) => void;
  /** Texts that stay on one line, e.g. device names without spaces. */
  oneLine?: string;
  /** Texts that are not hyphenated: sentences whose words fit, log lines. */
  unhyphenated?: string;
  /** Labels Ionic would end in "…" when the row is narrow; they wrap instead. */
  uncut?: string;
}

// A name without spaces, longer than a line at 320 px and 200 % text.
const LONG_NAME = 'DIFLUIDMIRCROBALANCETI';
/** Device names stay on one line, ending in "…", with the whole name as title. */
const DEVICE_NAMES = '.device-name';

const withLongScaleName = (data: FirstBrewData) => {
  const settings: StoredSettings = data.SETTINGS[0];
  settings.scale_id = 'AA:BB:CC:DD:EE:01';
  settings.scale_type = 'DIFLUIDMICROBALANCETI';
  settings.known_bluetooth_devices = [
    {
      kind: 'SCALE',
      type: 'DIFLUIDMICROBALANCETI',
      id: 'AA:BB:CC:DD:EE:01',
      name: LONG_NAME,
      label: '',
      last_connected: 1758000000,
      platform: 'android',
    },
  ];
};

const withTwoScales = (data: FirstBrewData) => {
  withLongScaleName(data);
  const settings: StoredSettings = data.SETTINGS[0];
  const second = 'AA:BB:CC:DD:EE:03';
  settings.known_bluetooth_devices = [
    ...(settings.known_bluetooth_devices as object[]),
    {
      kind: 'SCALE',
      type: 'LUNAR',
      id: second,
      name: 'LUNAR-F',
      label: '',
      last_connected: 1758000000,
      platform: 'android',
    },
  ];
  settings.scale_setups = [
    { id: settings.scale_id, role: 'all' },
    { id: second, role: 'filter' },
  ];
};

const withLongPressureName = (data: FirstBrewData) => {
  const settings: StoredSettings = data.SETTINGS[0];
  settings.pressure_id = 'AA:BB:CC:DD:EE:02';
  settings.pressure_type = 'POPSICLE';
  settings.known_bluetooth_devices = [
    {
      kind: 'PRESSURE',
      type: 'POPSICLE',
      id: 'AA:BB:CC:DD:EE:02',
      name: LONG_NAME,
      label: '',
      last_connected: 1758000000,
      platform: 'android',
    },
  ];
};

const fromDevices = (pane: string) => async (page: Page) => {
  await fromProfile('settings/geraete', 'app-settings-group-page')(page);
  await page
    .locator(`app-settings-group-page [data-pane-page="${pane}"]`)
    .click();
  // eslint-disable-next-line playwright/no-raw-locators -- layout checks measure Ionic containers without a role
  await expect(page.locator('app-device-page ion-content')).toBeVisible();
};

/** The page of the first of two scales, from their list. */
const fromScaleList = async (page: Page) => {
  await fromDevices('waage')(page);
  // eslint-disable-next-line playwright/no-raw-locators -- the row is named by the scale, which the seed sets
  const row = page.locator(
    'app-device-page:not(.ion-page-hidden) [data-pane-page="waage-1"]',
  );
  await row.click();
  await expect(
    // eslint-disable-next-line playwright/no-raw-locators -- layout checks measure Ionic containers without a role
    page.locator('app-device-page:not(.ion-page-hidden) app-scale-setup'),
  ).toBeVisible();
};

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

// A settings group by the icon of its hub row (GROUP_ICONS); the rows are buttons without a target.
const GROUP_ICON: Readonly<Record<string, string>> = {
  'settings/geraete': 'bluetooth-outline',
  'settings/daten': 'save-outline',
  'settings/allgemein': 'options-outline',
  'settings/datenschutz': 'shield-checkmark-outline',
  'settings/info': 'information-circle-outline',
};

const fromProfile = (path: string, page: string) => async (app: Page) => {
  await tab('profile')(app);
  // eslint-disable-next-line playwright/no-raw-locators -- the row by its icon, not its text
  await app
    .locator('app-profile ion-item', {
      has: app.locator(`ion-icon[name="${GROUP_ICON[path]}"]`),
    })
    .click();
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
      await page.locator('dashboard app-add-button button').click();
      await expect(page.locator(`ion-modal ${BREW_FORM.whole}`)).toBeVisible();
    },
    known: {
      overflow:
        'field labels (e.g. ground coffee) are wider than the screen and cut by the field',
      targets:
        'graph buttons 66×40, unit selects g/ml 24–40 px wide, Cancel/Save 40 px high',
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
    name: 'log view',
    open: async (page) => {
      await fromProfile('settings/info', 'app-settings-group-page')(page);
      // eslint-disable-next-line playwright/no-raw-locators -- the row by its target, not its text
      await page.locator('app-info-help [data-pane-page="logs"]').click();
      // eslint-disable-next-line playwright/no-raw-locators -- the row by its place, not its text: the last row of the log page
      await page.locator('log ion-item[detail="true"][lines="none"]').click();
      // eslint-disable-next-line playwright/no-raw-locators -- layout checks measure Ionic containers without a role
      await expect(page.locator('app-log-view ion-content')).toBeVisible();
    },
    unhyphenated: 'app-log-view ol.entries > li',
  },
  {
    name: 'contact',
    open: async (page) => {
      await fromProfile('settings/info', 'app-settings-group-page')(page);
      // eslint-disable-next-line playwright/no-raw-locators -- the first row, Support & contact, whatever its language
      await page.locator('app-info-help ion-item').first().click();
      // eslint-disable-next-line playwright/no-raw-locators -- layout checks measure Ionic containers without a role
      await expect(page.locator('contact ion-content')).toBeVisible();
    },
    unhyphenated: 'contact .bq-lead',
  },
  {
    name: 'hub with search hits',
    open: async (page) => {
      await tab('profile')(page);
      // The English name, which the search reads in every language: a shortened word only hits
      // texts of the app language.
      // eslint-disable-next-line playwright/no-raw-locators -- layout checks measure Ionic containers without a role
      await page.locator('app-profile ion-searchbar input').fill('tare');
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
    seed: withLongScaleName,
  },
  {
    name: 'scale',
    open: fromDevices('waage'),
    rows: true,
    seed: withLongScaleName,
  },
  {
    name: 'two scales',
    open: fromDevices('waage'),
    rows: true,
    seed: withTwoScales,
  },
  {
    // A device set up, in its head and among the known ones.
    name: 'pressure sensor',
    open: fromDevices('drucksensor'),
    rows: true,
    seed: withLongPressureName,
    oneLine: DEVICE_NAMES,
  },
  {
    // Switched on, a stepper shows ✕ beside its value: four controls in one row.
    name: 'scale with automatic start and stop',
    open: fromDevices('waage'),
    rows: true,
    steppers: true,
    links: true,
    seed: (data) => {
      const settings: StoredSettings = data.SETTINGS[0];
      settings.bluetooth_scale_listening_threshold_active = true;
      settings.bluetooth_scale_espresso_stop_on_no_weight_change = true;
    },
  },
  {
    name: 'page of one of two scales',
    open: fromScaleList,
    rows: true,
    seed: withTwoScales,
  },
  {
    // The curves to choose, with those of the second weight a filter scale records.
    name: 'live graph',
    open: fromDevices('live-graph'),
    rows: true,
    uncut: 'ion-checkbox [part="label"]',
    seed: (data) => {
      const settings: StoredSettings = data.SETTINGS[0];
      settings.scale_id = 'AA:BB:CC:DD:EE:03';
      settings.scale_type = 'TIMEMORESCALE';
    },
  },
  {
    name: 'known devices',
    open: fromDevices('bekannte-geraete'),
    rows: true,
    seed: withLongScaleName,
    oneLine: DEVICE_NAMES,
  },
  {
    name: 'data',
    open: fromProfile('settings/daten', 'app-settings-group-page'),
    rows: true,
  },
  {
    // A name of the wheel without a break, an own aroma and the count beside
    // the arrow of an opened group.
    name: 'aroma sheet',
    open: async (page) => {
      await tab('brews')(page);
      // eslint-disable-next-line playwright/no-raw-locators -- the card by its tag, whatever its language
      const card = page.locator('brew app-brew-card').first();
      // Its head opens it and shows the "…".
      await card.getByRole('button').first().click();
      // eslint-disable-next-line playwright/no-raw-locators -- the "…" of the card by its place, not its text
      const more = card.locator('app-card-actions button.more');
      // eslint-disable-next-line playwright/no-raw-locators -- the entry by its symbol, whatever its language
      const cupping = page.locator(
        '[role=menuitem]:has(ion-icon[name="beanconqueror-nodo-chart-radar"])',
      );
      // A tap while the card still opens can miss the sheet; tap again then.
      for (let tries = 0; tries < 5 && !(await cupping.isVisible()); tries++) {
        await more.click();
        await cupping
          .waitFor({ state: 'visible', timeout: 2000 })
          .catch(() => undefined);
      }
      await cupping.click();
      // eslint-disable-next-line playwright/no-raw-locators -- the row to the aromas by its place, not its text
      await page.locator('app-cupping-page section.aromas button.link').click();
      // eslint-disable-next-line playwright/no-raw-locators -- layout checks measure Ionic containers without a role
      const sheet = page.locator('app-cupping-flavor-sheet');
      await sheet.waitFor();
      // eslint-disable-next-line playwright/no-raw-locators -- the arrow of the first group, whatever its language
      await sheet.locator('.expand').first().click();
    },
    seed: (data) => {
      Object.assign(data.BREWS[0], {
        cupped_flavor: {
          predefined_flavors: { '4': true },
          custom_flavors: ['Schwarze Johannisbeere'],
        },
      });
    },
  },
  {
    name: 'privacy with AI fields',
    open: fromProfile('settings/datenschutz', 'app-settings-group-page'),
    rows: true,
    known: {
      overflow:
        'the head title "Datenschutz & Verbindungen" reaches past the screen edge',
    },
    uncut: 'ion-item.api-key [slot="label"]',
    seed: (data) => {
      // A stored key, so its hidden end and "Show" share the row with its label.
      Object.assign(data.SETTINGS[0], {
        ai_provider: 'OPENAI',
        cloud_ai_api_key: 'sk-test-7Qx2',
        cloud_ai_model: 'gpt-4o-mini',
      });
    },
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
        screen.seed?.(data);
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

    if (screen.links) {
      check(
        'links',
        'keeps the symbol of a link after its last word',
        expectLinkSymbolsAfterText,
      );
    }

    if (screen.steppers) {
      check(
        'steppers',
        'keeps the buttons and the value of its steppers apart',
        expectSteppersApart,
      );
    }

    const { oneLine, unhyphenated, uncut } = screen;
    if (uncut) {
      check('uncut', 'shows its field labels whole', async (page) =>
        expectUncut((await frontPage(page)).locator(uncut)),
      );
    }
    if (oneLine) {
      check('oneLine', 'keeps names on one line', async (page) =>
        expectOneLine((await frontPage(page)).locator(oneLine)),
      );
    }
    if (unhyphenated) {
      check(
        'hyphens',
        'does not hyphenate its sentences and log lines',
        (page) => expectNoHyphenation(page.locator(unhyphenated)),
      );
    }
  });
}
