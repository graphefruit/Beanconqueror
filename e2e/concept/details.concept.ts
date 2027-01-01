import { writeFileSync } from 'node:fs';

import type { Locator, Page, TestInfo } from '@playwright/test';

import { expect, test } from '../fixtures';
import { BEANS } from '../support/bean-data';
import { BREWS, createBrewListDataSet } from '../support/brew-list';
import { waitForAnimations } from '../support/layout';
import { openTab } from '../support/navigation';
import { seedDatabase } from '../support/seed';
import { conceptFile, measure, openFrameIn, type Targets } from './measure';

/**
 * The brew and the bean details against the detail frames of the concept:
 * the boxes of bar, head, first groups and footer relative to the page, the
 * heights of the groups by their heading, and a picture of the whole detail.
 * The brew follows the Sanremo espresso of the frame, the bean the bag of
 * the frame; the further cases (several beans, a blend, a bean roasted by
 * the user, an old brew in old units with empty fields) are only pictured.
 * Run with CONCEPT_FRAMES on the folder of the concept and CONCEPT_PAGE on
 * its page (`file.html`).
 */

/** The day the frames are drawn on. */
const FRAME_NOW = new Date('2026-12-14T14:00:00+01:00');
const DAY_S = 86_400;

const APP_BAR = 'app-detail-bar';
const APP: Targets = {
  bar: `${APP_BAR} ion-toolbar`,
  back: `${APP_BAR} .back`,
  title: `${APP_BAR} .title`,
  edit: `${APP_BAR} .edit`,
  more: `${APP_BAR} .more`,
  head: 'app-detail-head',
  tile: 'app-detail-head app-thumb',
  name: 'app-detail-head h2',
  line: 'app-detail-head p.lines',
  rating: 'app-detail-head app-card-rating',
  heart: 'app-detail-head .heart',
  rest: 'app-detail-head .rest',
  group: 'app-detail-group',
  groupTitle: 'app-detail-group h3',
  grid: 'app-detail-group app-card-values dl',
  label: 'app-detail-group .bq-card-value-label',
  number: 'app-detail-group .bq-card-value-text.figure',
  text: 'app-detail-group .bq-card-value-text:not(.figure)',
  foot: 'ion-footer app-save-line',
  main: 'ion-footer app-save-line ion-button.bq-primary',
};

const FRAME: Targets = {
  bar: '.dbar',
  back: '.dbar .back',
  title: '.dbar h3',
  edit: '.dbar .tbtn',
  more: '.dbar .ibtn',
  head: '.dv .dcard:first-child',
  tile: '.dhead .tile',
  name: '.dhead .nm',
  line: '.dhead .s1',
  rating: '.dhead .star',
  heart: '.dhead .fav',
  rest: '.big-ms',
  group: '.dv .dcard:nth-child(2)',
  groupTitle: '.dv .dcard > h5',
  grid: '.dv .dcard .g',
  label: '.dv .dcard .g dt',
  number: '.dv .dcard .g dd.nm',
  text: '.dv .dcard .g dd.tx',
  foot: '.dfoot',
  main: '.dfoot .pill',
};

/** The fields of the brew form, all switched on for the frame. */
const BREW_FIELDS = [
  'brew_temperature_time',
  'brew_time',
  'grind_size',
  'grind_weight',
  'mill',
  'mill_speed',
  'mill_timer',
  'pressure_profile',
  'method_of_preparation',
  'brew_quantity',
  'bean_type',
  'brew_temperature',
  'note',
  'coffee_type',
  'coffee_concentration',
  'coffee_first_drip_time',
  'coffee_blooming_time',
  'rating',
  'tds',
  'brew_beverage_quantity',
  'attachments',
  'method_of_preparation_tool',
  'water',
  'bean_weight_in',
  'vessel',
] as const;

/** The fields of the bean form, all switched on for the frame. */
const BEAN_FIELDS = [
  'name',
  'buyDate',
  'roastingDate',
  'beanMix',
  'aromatics',
  'note',
  'roaster',
  'roast',
  'roast_range',
  'weight',
  'cost',
  'attachments',
  'url',
  'ean_article_number',
  'cupping_points',
  'decaffeinated',
  'bean_roasting_type',
  'bean_information',
  'country',
  'region',
  'farm',
  'farmer',
  'elevation',
  'harvest_time',
  'variety',
  'processing',
  'certification',
  'percentage',
  'purchasing_price',
  'fob_price',
  'rating',
  'bestDate',
  'openDate',
  'co2e_kg',
] as const;

type Stored = Record<string, unknown> & {
  config: { uuid: string; unix_timestamp: number };
};

/** The Sanremo espresso and the bag of the frames, and the cases around them. */
function dataSet(): object {
  const data = createBrewListDataSet() as unknown as Record<
    'BREWS' | 'BEANS' | 'MILL' | 'PREPARATION' | 'SETTINGS',
    Stored[]
  >;
  const now = Math.floor(FRAME_NOW.getTime() / 1000);
  const day = (date: string) =>
    new Date(`${date}T10:00:00+01:00`).toISOString();
  const bean = (name: string) =>
    data.BEANS.find((entry) => entry['name'] === name)!;
  const brew = (uuid: string) =>
    data.BREWS.find((entry) => entry.config.uuid === uuid)!;
  const [, espresso] = data.PREPARATION;
  const [hand] = data.MILL;
  Object.assign(espresso, { name: 'Sanremo YOU', type: 'SANREMO_YOU' });
  Object.assign(hand, {
    name: 'Eureka Mignon Specialita',
    has_adjustable_speed: true,
    has_timer: true,
    burrs: [
      { config: { uuid: hand.config.uuid }, name: 'Stock', archived: false },
      {
        config: { uuid: 'burr-ssp' },
        name: 'SSP Multi-Purpose',
        archived: false,
      },
    ],
  });
  Object.assign(bean(BEANS.alpha), {
    name: 'Daterra Sweet Collection',
    roaster: 'Bonanza',
    roastingDate: day('2026-11-28'),
    bean_roasting_type: 'ESPRESSO',
    weight: 1000,
  });
  Object.assign(bean(BEANS.ethiopia), {
    name: 'Kiambu AA',
    roaster: 'The Barn',
    roastingDate: day('2026-11-18'),
    bestDate: day('2026-12-02'),
    openDate: day('2026-11-29'),
    buyDate: day('2026-11-25'),
    bean_roasting_type: 'FILTER',
    roast: 'CITY_ROAST',
    roast_range: 2,
    beanMix: 'SINGLE_ORIGIN',
    weight: 250,
    cost: 18.9,
    favourite: true,
    rating: 4.5,
    aromatics: 'Schwarze Johannisbeere, Grapefruit, Rohrzucker',
    note: 'Saftig und klar; im V60 mit 94 °C am besten.',
    bean_information: [
      {
        country: 'Kenia',
        region: 'Kiambu',
        farm: 'Gethumbwini Estate',
        farmer: '',
        elevation: '1700',
        harvest_time: '',
        variety: 'SL28, SL34',
        processing: 'Gewaschen',
        certification: '',
        percentage: 0,
        purchasing_price: 0,
        fob_price: 0,
      },
    ],
  });
  Object.assign(brew(BREWS.favourite), {
    method_of_preparation: espresso.config.uuid,
    mill: hand.config.uuid,
    mill_burr: 'burr-ssp',
    preparationDeviceBrew: {
      type: 'SANREMO_YOU',
      params: { selectedMode: 'PROFILE_P1_CONTROLLING', stopAtWeight: 36 },
    },
    flow_profile: `brews/${BREWS.favourite}_flow_profile.json`,
    grind_weight: 18,
    brew_beverage_quantity: 37.2,
    brew_beverage_quantity_type: 'GR',
    brew_time: 27,
    grind_size: '2.4',
    brew_temperature: 93,
    rating: 4,
    favourite: false,
    mill_speed: 1200,
    mill_timer: 11,
    bean_weight_in: 18.1,
    coffee_type: 'Espresso',
    coffee_concentration: 'Normal',
    pressure_profile: 'Blooming-Profil 9 bar',
    coffee_first_drip_time: 7,
    coffee_blooming_time: 5,
    tds: 9.8,
    cupped_flavor: {
      predefined_flavors: {},
      custom_flavors: ['Milchschokolade', 'Haselnuss'],
    },
    note: 'Süß und rund, eine Spur zu lang gelaufen.',
    config: {
      ...brew(BREWS.favourite).config,
      unix_timestamp: now - 20 * 60,
    },
  });
  // The rest of the bag of the frame: 213 g of 250 g.
  brew(BREWS.best).grind_weight = 15;
  brew(BREWS.archivedPreparation).grind_weight = 22;
  for (const old of [BREWS.best, BREWS.archivedPreparation]) {
    brew(old).config.unix_timestamp = now - 2 * DAY_S;
  }
  const settings = data.SETTINGS[0];
  const allOn = (keys: readonly string[]) =>
    Object.fromEntries(keys.map((key) => [key, true]));
  return {
    ...data,
    SETTINGS: [
      {
        ...settings,
        language: 'de',
        theme_mode: 'DEVICE',
        date_format: 'DD.MM.YYYY',
        manage_parameters: allOn(BREW_FIELDS),
        bean_manage_parameters: allOn(BEAN_FIELDS),
        bean_rating: 5,
        bean_rating_steps: 0.5,
      },
    ],
  };
}

/** Each box relative to the top left corner of the page. */
function boxes(
  measured: Record<
    string,
    { x: number; y: number; width: number; height: number } | null
  >,
): Record<string, object | null> {
  return Object.fromEntries(
    Object.entries(measured).map(([name, box]) => [
      name,
      box ? { x: box.x, y: box.y, width: box.width, height: box.height } : null,
    ]),
  );
}

/** The height of each group by its heading. */
function groupHeights(
  scope: Locator | Page,
  groups: string,
  heading: string,
): Promise<Record<string, number>> {
  return scope
    .locator(groups)
    .evaluateAll(
      (elements, selector) =>
        Object.fromEntries(
          elements.map((element) => [
            element.querySelector(selector)?.textContent?.trim() ?? '',
            Math.round(element.getBoundingClientRect().height * 10) / 10,
          ]),
        ),
      heading,
    );
}

type Detail = 'brew' | 'bean';

async function openDetail(page: Page, detail: Detail): Promise<void> {
  await page.clock.install({ time: FRAME_NOW });
  await seedDatabase(page, dataSet());
  await page.goto('/');
  // Opened from the sheet of "…" of the opened card, in German.
  const open = async (card: Locator, name: string) => {
    if ((await card.getAttribute('aria-expanded')) !== 'true') {
      await card.click();
    }
    await page
      .getByRole('button', { name: `Weitere Aktionen für ${name}` })
      .first()
      .click();
    await page.getByRole('menuitem', { name: 'Details', exact: true }).click();
  };
  if (detail === 'brew') {
    await openTab(page, 'Brühungen');
    await open(
      page.getByRole('button', { name: /^Daterra Sweet Collection / }).first(),
      'Daterra Sweet Collection',
    );
    await expect(page.locator('brew-detail app-detail-head')).toBeVisible();
  } else {
    await openTab(page, 'Bohnen');
    await page.getByRole('searchbox').fill('Kiambu');
    await open(
      page.getByRole('button', { name: /^Kiambu AA / }).first(),
      'Kiambu AA',
    );
    await expect(
      page.locator('app-beans-detail app-detail-head'),
    ).toBeVisible();
  }
  await waitForAnimations(page);
}

async function check(
  page: Page,
  testInfo: TestInfo,
  detail: Detail,
  width: string,
  textScale: string,
): Promise<void> {
  await openDetail(page, detail);
  const name = `details/${detail}-${width}-${textScale}-${testInfo.project.name}`;
  const scope = detail === 'brew' ? 'brew-detail' : 'app-beans-detail';
  const targets = Object.fromEntries(
    Object.entries(APP).map(([key, selector]) => [key, `${scope} ${selector}`]),
  );
  const app = await measure(page, targets, conceptFile(`${name}-app`));
  const appGroups = await groupHeights(page, `${scope} app-detail-group`, 'h3');
  // The whole detail in one picture.
  await page
    .locator(`${scope} ion-content`)
    .evaluate((content: HTMLElement & { scrollToBottom?: () => void }) =>
      content.scrollToBottom?.(),
    );
  await page.screenshot({
    path: `${conceptFile(`${name}-app-end`)}.png`,
    animations: 'disabled',
  });

  const { framePage, frame } = await openFrameIn(
    page,
    process.env['CONCEPT_PAGE'] ?? 'index.html',
    detail === 'brew' ? '#r-bdetail' : '#r-bodetail',
  );
  const dark = testInfo.project.use.colorScheme === 'dark';
  const anchor = detail === 'brew' ? 'r-bdetail' : 'r-bodetail';
  for (const [key, value] of [
    ['w', width],
    ['tf', textScale],
    ['mode', dark ? 'dark' : 'light'],
    ['dord', 'a'],
    ['rest', 'R1'],
  ]) {
    const button = framePage.locator(
      `#${anchor} button[data-k="${key}"][data-v="${value}"]`,
    );
    if ((await button.count()) > 0) {
      await button.click();
    }
  }
  const drawn = await measure(
    frame.locator('.ph'),
    FRAME,
    conceptFile(`${name}-frame`),
  );
  const frameGroups = await groupHeights(frame.locator('.ph'), '.dcard', 'h5');
  await framePage.close();
  await page.bringToFront();
  const body = `${JSON.stringify(
    {
      app: boxes(app),
      frame: boxes(drawn),
      appGroups,
      frameGroups,
    },
    null,
    2,
  )}\n`;
  writeFileSync(conceptFile(`${name}-boxes.json`), body);
  await testInfo.attach(`${detail}-details`, {
    body,
    contentType: 'application/json',
  });
}

for (const detail of ['brew', 'bean'] as const) {
  test(`${detail} details against the concept`, async ({ page }, testInfo) => {
    test.setTimeout(180_000);
    const project = testInfo.project.name;
    test.skip(project.includes('webkit'), 'measured in Chromium');
    const width = project.startsWith('tablet')
      ? '1024'
      : project.startsWith('320')
        ? '320'
        : '390';
    await check(
      page,
      testInfo,
      detail,
      width,
      project.includes('text200') ? '2' : '1',
    );
  });
}
