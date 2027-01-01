import { writeFileSync } from 'node:fs';

import type { Locator, Page, TestInfo } from '@playwright/test';

import { expect, test } from '../fixtures';
import { createBeanDataSet } from '../support/bean-data';
import { searchBeans } from '../support/beans';
import { waitForAnimations } from '../support/layout';
import { openTab } from '../support/navigation';
import { seedDatabase } from '../support/seed';
import { checkActions } from './actions';
import { conceptFile, measure, openFrameIn, type Targets } from './measure';

/**
 * The bean card in each view (compact, standard, detailed, and compact and
 * standard opened) against the bean frame of the concept: the boxes of the
 * card of the first bean relative to it, and the height of each card by its
 * name. The beans follow those of the frame: a bag of 250 g, one of 1 kg,
 * one nearly empty, a stored bean with only roast category and blend, one
 * without roast date and weight, a frozen bag of three portions, a thawed
 * portion, a decaffeinated and a self-roasted bean. Run with CONCEPT_FRAMES
 * on the folder of the concept and CONCEPT_PAGE on the page and frame of its
 * bean cards (`file.html#anchor`).
 */

type View = 'K' | 'S' | 'A' | 'K-open' | 'S-open';

const LEVEL: Record<View, string> = {
  K: 'compact',
  S: 'standard',
  A: 'detailed',
  'K-open': 'compact',
  'S-open': 'standard',
};

const CARD = 'app-bean-card app-list-row';
const FIRST = 'Kiambu AA';
const FIRST_UUID = 'bean-0000-4000-8000-000000000001';
const NAMES = [
  FIRST,
  'Äthiopien Natural',
  'Daterra Sweet Collection',
  'Guji Natural',
  'Honduras Marcala',
  'Hausmischung',
  'Kolumbien Huila Geisha',
  'Ruanda Huye Mountain',
  'Kolumbien Decaf',
  'Äthiopien Sidamo',
];

function appTargets(card: string): Targets {
  return {
    card,
    tile: `${card} app-thumb`,
    title: `${card} .title`,
    sub: `${card} .sub`,
    rating: `${card} .marks app-card-rating`,
    heart: `${card} .marks .heart`,
    chevron: `${card} .marks .chevron`,
    rest: `${card} app-bean-rest`,
    bars: `${card} app-bean-rest app-rest-bar`,
    restText: `${card} app-bean-rest .text`,
    line: `${card} .rule`,
    grid: `${card} .values app-card-values dl`,
    cell1: `${card} .values .bq-card-value`,
    label: `${card} .values .bq-card-value-label`,
    extra: `${card} .extra app-card-values dl`,
  };
}

function frameTargets(card: string): Targets {
  return {
    card,
    tile: `${card} .tile`,
    title: `${card} .tt`,
    sub: `${card} .st`,
    rating: `${card} .hr .star`,
    heart: `${card} .fav`,
    chevron: `${card} .chev`,
    rest: `${card} .msw .ms`,
    bars: `${card} .msw .bars`,
    restText: `${card} .msw .n`,
    line: `${card} .ln`,
    grid: `${card} .g:not(.gx)`,
    cell1: `${card} .g:not(.gx) > div`,
    label: `${card} .g:not(.gx) dt`,
    extra: `${card} .gx`,
  };
}

/** The values a bean card shows as delivered, and the note. */
const DELIVERED = {
  roaster: true,
  weight: true,
  rating: true,
  roastingDate: true,
  roast: true,
  bean_roasting_type: true,
  beanMix: true,
  cost: true,
  aromatics: true,
  note: true,
};

/** The day the frame is drawn on. */
const FRAME_NOW = new Date('2026-12-14T12:00:00+01:00');
const DAY_MS = 86_400_000;

type Stored = Record<string, unknown> & {
  config: { uuid: string; unix_timestamp: number };
};

/** The beans of the frame, with brews that leave the rest it shows. */
function dataSet(): object {
  const data = createBeanDataSet({ now: FRAME_NOW }) as unknown as {
    BEANS: Stored[];
    BREWS: Stored[];
    SETTINGS: Record<string, unknown>[];
  };
  const [template] = data.BEANS;
  const [brewTemplate] = data.BREWS;
  const day = (date: string) =>
    new Date(`${date}T10:00:00+01:00`).toISOString();
  const beans: Stored[] = [];
  const brews: Stored[] = [];
  const origin = (
    country: string,
    region = '',
    variety = '',
    processing = '',
  ) => ({
    ...(template['bean_information'] as object[])[0],
    country,
    region,
    variety,
    processing,
  });
  const ORIGINS: Record<string, object[]> = {
    [FIRST]: [origin('Kenia', 'Kiambu', 'SL28, SL34', 'Gewaschen')],
    'Daterra Sweet Collection': [
      origin(
        'Brasilien',
        'Cerrado Mineiro',
        'Mundo Novo, Catuaí',
        'Pulped Natural',
      ),
    ],
    'Guji Natural': [origin('Äthiopien', 'Guji', 'Heirloom', 'Natural')],
    'Honduras Marcala': [
      origin('Honduras', 'Marcala', 'Catuaí, Lempira', 'Gewaschen'),
    ],
    Hausmischung: [
      {
        ...origin('Brasilien', 'Cerrado', 'Catuaí', 'Natural'),
        percentage: 60,
      },
      {
        ...origin('Indien', 'Chikmagalur', 'Robusta', 'Gewaschen'),
        percentage: 40,
      },
    ],
    'Kolumbien Huila Geisha': [
      origin('Kolumbien', 'Huila', 'Geisha', 'Gewaschen'),
    ],
    'Ruanda Huye Mountain': [
      origin('Ruanda', 'Huye', 'Red Bourbon', 'Gewaschen'),
    ],
    'Kolumbien Decaf': [
      origin('Kolumbien', 'Huila', 'Caturra', 'Zuckerrohr-Entkoffeinierung'),
    ],
    'Äthiopien Sidamo': [
      origin('Äthiopien', 'Sidamo', 'Heirloom', 'Gewaschen'),
    ],
  };
  const add = (name: string, values: object, used = 0): Stored => {
    const index = beans.length + 1;
    const uuid = `bean-0000-4000-8000-${String(index).padStart(12, '0')}`;
    const bean: Stored = {
      ...template,
      name,
      roaster: '',
      roast: 'UNKNOWN',
      roast_custom: '',
      bean_roasting_type: 'FILTER',
      beanMix: 'SINGLE_ORIGIN',
      roastingDate: '',
      weight: 0,
      rating: 0,
      favourite: false,
      decaffeinated: false,
      frozenDate: '',
      unfrozenDate: '',
      frozenId: '',
      frozenGroupId: '',
      cost: 0,
      aromatics: '',
      note: '',
      attachments: [],
      finished: false,
      bean_roast_information: {
        ...(template['bean_roast_information'] as object),
        bean_uuid: '',
      },
      bean_information: ORIGINS[name] ?? [origin('')],
      ...values,
      config: {
        ...(template['config'] as object),
        uuid,
        unix_timestamp: 1_700_000_000 + index,
      },
    };
    beans.push(bean);
    if (used > 0) {
      brews.push({
        ...brewTemplate,
        bean: uuid,
        grind_weight: used,
        bean_weight_in: 0,
        config: {
          ...(brewTemplate['config'] as object),
          uuid: `brew-0000-4000-8000-${String(index).padStart(12, '0')}`,
          unix_timestamp: Math.floor((FRAME_NOW.getTime() - DAY_MS) / 1000),
        },
      });
    }
    return bean;
  };
  const filter = { bean_roasting_type: 'FILTER' };
  const espresso = { bean_roasting_type: 'ESPRESSO' };
  const north = { roaster: 'Rösterei Nord' };
  add(
    FIRST,
    {
      ...filter,
      roaster: 'The Barn',
      roast: 'CITY_ROAST',
      roastingDate: day('2026-11-18'),
      weight: 250,
      rating: 4.5,
      favourite: true,
      cost: 18.9,
      aromatics: 'Schwarze Johannisbeere, Grapefruit, Rohrzucker',
      note: 'Saftig und klar; im V60 mit 94 °C am besten.',
    },
    37,
  );
  // A stored bean: only roast category and blend.
  add('Äthiopien Natural', filter);
  add(
    'Daterra Sweet Collection',
    {
      ...espresso,
      roaster: 'Bonanza',
      roast: 'FULL_CITY_ROAST',
      roastingDate: day('2026-11-28'),
      weight: 1000,
      rating: 4,
      cost: 42.5,
    },
    390,
  );
  add(
    'Guji Natural',
    {
      ...filter,
      roaster: 'Five Elephant',
      roast: 'CINNAMON_ROAST',
      roastingDate: day('2026-12-05'),
      weight: 500,
      cost: 26,
    },
    38,
  );
  // Nearly empty: red.
  add(
    'Honduras Marcala',
    {
      ...espresso,
      ...north,
      roast: 'FULL_CITY_ROAST',
      roastingDate: day('2026-10-20'),
      weight: 50,
      rating: 3.5,
      cost: 11.5,
    },
    38,
  );
  // Without roast date and weight.
  add('Hausmischung', {
    ...espresso,
    ...north,
    roast: 'VIENNA_ROAST',
    beanMix: 'BLEND',
    rating: 4,
    note: 'Alter Eintrag ohne Röstdatum und ohne Gewicht.',
  });
  for (const id of ['KO1', 'KO2', 'KO3']) {
    add('Kolumbien Huila Geisha', {
      ...filter,
      ...north,
      roast: 'CINNAMON_ROAST',
      roastingDate: day('2026-10-02'),
      frozenDate: day('2026-10-09'),
      frozenId: id,
      frozenGroupId: 'group-ko',
      weight: 60,
      rating: 5,
      favourite: true,
    });
  }
  add('Ruanda Huye Mountain', {
    ...filter,
    ...north,
    roast: 'CITY_ROAST',
    roastingDate: day('2026-10-15'),
    frozenDate: day('2026-10-22'),
    unfrozenDate: day('2026-12-11'),
    frozenId: 'RU1-2',
    weight: 70,
  });
  add(
    'Kolumbien Decaf',
    {
      ...espresso,
      ...north,
      roast: 'FULL_CITY_ROAST',
      roastingDate: day('2026-12-02'),
      decaffeinated: true,
      weight: 250,
      rating: 3.5,
    },
    36,
  );
  const green = beans[0]['bean_roast_information'] as object;
  add('Äthiopien Sidamo', {
    ...filter,
    roast: 'CITY_ROAST',
    roastingDate: day('2026-12-09'),
    weight: 180,
    bean_roast_information: { ...green, bean_uuid: 'green-1' },
  });
  return {
    ...data,
    BEANS: beans,
    BREWS: brews,
    SETTINGS: [
      {
        ...data.SETTINGS[0],
        language: 'de',
        theme_mode: 'DEVICE',
        bean_rating: 5,
        bean_rating_steps: 0.5,
        // The values of the card and the form as the app delivers them.
        bean_visible_list_view_parameters: {
          ...(data.SETTINGS[0]['bean_visible_list_view_parameters'] as object),
          ...DELIVERED,
          country: false,
        },
        // The form records the origin, so detailed shows it.
        bean_manage_parameters: {
          ...(data.SETTINGS[0]['bean_manage_parameters'] as object),
          ...DELIVERED,
          bean_information: true,
          country: true,
          region: true,
          variety: true,
          processing: true,
        },
        bean_sort: undefined,
      },
    ],
  };
}

/** Each box relative to the top left corner of the first card. */
function relative(
  boxes: Record<
    string,
    { x: number; y: number; width: number; height: number } | null
  >,
): Record<string, object | null> {
  const card = boxes['card'];
  return Object.fromEntries(
    Object.entries(boxes).map(([name, box]) => [
      name,
      box && card
        ? {
            x: Math.round((box.x - card.x) * 10) / 10,
            y: Math.round((box.y - card.y) * 10) / 10,
            width: box.width,
            height: box.height,
          }
        : null,
    ]),
  );
}

/** The height of each card by the name of its bean. */
function heights(
  scope: Locator | Page,
  cards: string,
  title: string,
): Promise<Record<string, number>> {
  return scope
    .locator(cards)
    .evaluateAll(
      (elements, selector) =>
        Object.fromEntries(
          elements
            .filter((element) => element.getBoundingClientRect().height > 1)
            .map((element) => [
              (element.querySelector(selector)?.textContent ?? '')
                .replace(/\s+/g, ' ')
                .trim()
                .replace(/,.*$/, ''),
              Math.round(element.getBoundingClientRect().height * 10) / 10,
            ]),
        ),
      title,
    );
}

async function startApp(page: Page, view: View): Promise<void> {
  await page.clock.install({ time: FRAME_NOW });
  await page.addInitScript(
    (level) => localStorage.setItem('CARD_LEVEL_BEANS', level),
    LEVEL[view],
  );
  await seedDatabase(page, dataSet());
  await page.goto('/');
  await openTab(page, 'Bohnen');
  await expect(page.locator(CARD).first()).toBeVisible();
  // The first bean of the frame on top: the list sorts by name.
  await searchBeans(page, FIRST);
  await expect(page.locator(CARD).filter({ visible: true })).toHaveCount(1);
  if (view.endsWith('-open')) {
    await page
      .locator(`app-bean-card[data-bean="${FIRST_UUID}"] button.head`)
      .click();
    await expect(page.locator(`${CARD}.open`).first()).toBeVisible();
  }
}

async function check(
  page: Page,
  testInfo: TestInfo,
  view: View,
  width: string,
  textScale: string,
): Promise<void> {
  await startApp(page, view);
  await waitForAnimations(page);
  const name = `bean-card-views/${view}-${width}-${textScale}-${testInfo.project.name}`;
  const firstApp = `app-bean-card[data-bean="${FIRST_UUID}"] app-list-row`;
  const app = await measure(
    page,
    appTargets(firstApp),
    conceptFile(`${name}-app`),
  );
  // Each bean on its own by a search, as the list builds only the cards on
  // screen and a frozen bag shows only by its filter or a search.
  const appHeights: Record<string, number> = {};
  for (const bean of NAMES) {
    await searchBeans(page, bean);
    await expect(
      page.locator(CARD).filter({ visible: true }).first(),
    ).toContainText(bean);
    Object.assign(appHeights, await heights(page, CARD, '.title'));
  }
  const [file, anchor] = (process.env['CONCEPT_PAGE'] ?? '').split('#');
  const { framePage, frame } = await openFrameIn(page, file, `#${anchor}`);
  const dark = testInfo.project.use.colorScheme === 'dark';
  for (const [key, value] of [
    ['stufe', view.replace('-open', '')],
    ['w', width],
    ['tf', textScale],
    ['mode', dark ? 'dark' : 'light'],
    ['rest', 'R1'],
    ['rt', 'zwei'],
    ['beutel', 'nein'],
    ['leer', 'strich'],
    ['tz', '1'],
  ]) {
    await framePage
      .locator(`#${anchor} button[data-k="${key}"][data-v="${value}"]`)
      .click();
  }
  // The frame opens Kiambu AA and the frozen bag; only "-open" keeps the first.
  // The frame draws itself anew on each tap: one open card after the other.
  const opened = frame.locator('.c.open .ck');
  for (let left = await opened.count(); left > 0; left--) {
    await opened.first().click();
    await expect(opened).toHaveCount(left - 1);
  }
  if (view.endsWith('-open')) {
    await frame.locator('.c[data-card="kiambu"] .ck').click();
  }
  const drawn = await measure(
    frame.locator('.ph'),
    frameTargets('.c[data-card="kiambu"]'),
    conceptFile(`${name}-frame`),
  );
  const frameHeights = await heights(frame.locator('.ph'), '.c', '.tt');
  await framePage.close();
  await page.bringToFront();
  const body = `${JSON.stringify(
    {
      app: relative(app),
      frame: relative(drawn),
      appHeights,
      frameHeights,
    },
    null,
    2,
  )}\n`;
  writeFileSync(conceptFile(`${name}-relative.json`), body);
  await testInfo.attach(`bean-card-${view}`, {
    body,
    contentType: 'application/json',
  });
}

for (const view of ['K', 'S', 'A', 'K-open', 'S-open'] as const) {
  test(`bean card ${view} against the concept`, async ({ page }, testInfo) => {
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
      view,
      width,
      project.includes('text200') ? '2' : '1',
    );
  });

  test.describe('at 130 %', () => {
    test.use({ textSize: '130%' });

    test(`bean card ${view} at 130 % on 320 and on the Pixel`, async ({
      page,
    }, testInfo) => {
      test.setTimeout(180_000);
      const project = testInfo.project.name;
      test.skip(
        !project.startsWith('390-chromium') &&
          !project.startsWith('320-chromium-light') &&
          !project.startsWith('320-chromium-dark'),
        'a phone of 320 and the Pixel',
      );
      const pixel = project.startsWith('390');
      if (pixel) {
        await page.setViewportSize({ width: 411, height: 823 });
      }
      await check(page, testInfo, view, pixel ? 'px' : '320', '1.3');
    });
  });
}

/** The width of the frame for the screen of a project. */
function frameWidth(project: string): string {
  return project.startsWith('tablet')
    ? '1024'
    : project.startsWith('320')
      ? '320'
      : '390';
}

test('bean actions against the concept', async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  const project = testInfo.project.name;
  test.skip(project.includes('webkit'), 'measured in Chromium');
  await startApp(page, 'S-open');
  await waitForAnimations(page);
  await checkActions(
    page,
    testInfo,
    'beans',
    page.locator(`app-bean-card[data-bean="${FIRST_UUID}"]`).first(),
    frameWidth(project),
    project.includes('text200') ? '2' : '1',
  );
});

test.describe('actions at 130 %', () => {
  test.use({ textSize: '130%' });

  test('bean actions at 130 % on 320, 390 and the Pixel', async ({
    page,
  }, testInfo) => {
    test.setTimeout(300_000);
    const project = testInfo.project.name;
    test.skip(
      !project.startsWith('390-chromium') &&
        !project.startsWith('320-chromium-light') &&
        !project.startsWith('320-chromium-dark'),
      'phones of 320 and 390 and the Pixel',
    );
    const widths = project.startsWith('390') ? ['390', 'px'] : ['320'];
    for (const width of widths) {
      if (width === 'px') {
        await page.setViewportSize({ width: 411, height: 823 });
      }
      await startApp(page, 'S-open');
      await waitForAnimations(page);
      await checkActions(
        page,
        testInfo,
        'beans',
        page.locator(`app-bean-card[data-bean="${FIRST_UUID}"]`).first(),
        width,
        '1.3',
      );
    }
  });
});
