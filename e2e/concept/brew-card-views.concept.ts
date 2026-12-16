import { writeFileSync } from 'node:fs';

import type { Locator, Page, TestInfo } from '@playwright/test';

import { expect, test } from '../fixtures';
import { BEAN_TEST_NOW } from '../support/beans';
import { BREWS, createBrewListDataSet } from '../support/brew-list';
import { waitForAnimations } from '../support/layout';
import { openTab } from '../support/navigation';
import { seedDatabase } from '../support/seed';
import { checkActions } from './actions';
import { conceptFile, measure, openFrameIn, type Targets } from './measure';

/**
 * The brew card in each view (compact, standard, detailed, standard
 * opened) against the brew frame of the concept: the boxes of the first
 * card relative to it, the heights of the cards and of the heads of the
 * days. The first brews follow the brews of the frame: an espresso with
 * every value, a filter brew, and an older brew with only a dose. Run with
 * CONCEPT_FRAMES on the folder of the concept and CONCEPT_PAGE on the page
 * and frame of its brew cards (`file.html#anchor`).
 */

type View = 'K' | 'S' | 'A' | 'S-open';

const LEVEL: Record<View, string> = {
  K: 'compact',
  S: 'standard',
  A: 'detailed',
  'S-open': 'standard',
};

const CARD = 'app-brew-card app-list-row';

const APP: Targets = {
  card: CARD,
  tile: `${CARD} app-thumb`,
  title: `${CARD} .title`,
  sub: `${CARD} .sub`,
  rating: `${CARD} .marks app-card-rating`,
  heart: `${CARD} .marks .heart`,
  chevron: `${CARD} .marks .chevron`,
  flow: `${CARD} app-brew-line`,
  line: `${CARD} .rule`,
  grid: `${CARD} .values app-card-values dl`,
  cell1: `${CARD} .values .bq-card-value`,
  label: `${CARD} .values .bq-card-value-label`,
  number: `${CARD} .values .bq-card-value-text.figure`,
  extra: `${CARD} .extra app-card-values dl`,
  day: 'app-brew-day-head .day',
  month: 'app-brew-day-head .month',
};

const FRAME: Targets = {
  card: '.c',
  tile: '.c .tile',
  title: '.c .tt',
  sub: '.c .st',
  rating: '.c .hr .star',
  heart: '.c .fav',
  chevron: '.c .chev',
  flow: '.c .fl',
  line: '.c .ln',
  grid: '.c .g',
  cell1: '.c .g > div',
  label: '.c .g dt',
  number: '.c .g dd.nm',
  extra: '.c .gx',
  day: '.dh',
  month: '.mh',
};

const DAY_S = 86_400;

/** The brews of the frame: an espresso, a filter brew, an older one with only a dose. */
function dataSet(): object {
  const data = createBrewListDataSet() as unknown as {
    BREWS: Record<string, unknown>[];
    PREPARATION: { config: { uuid: string } }[];
    SETTINGS: object[];
  };
  const [v60, espresso] = data.PREPARATION;
  const now = Math.floor(BEAN_TEST_NOW.getTime() / 1000);
  const at = (days: number, hours: number) => now - days * DAY_S - hours * 3600;
  const brews = data.BREWS.map((brew) => ({ ...brew }));
  const byUuid = (uuid: string) =>
    brews.find(
      (brew) => (brew['config'] as { uuid: string }).uuid === uuid,
    ) as Record<string, unknown>;
  const set = (uuid: string, when: number, values: object) => {
    const brew = byUuid(uuid);
    Object.assign(brew, values, {
      config: { ...(brew['config'] as object), unix_timestamp: when },
    });
  };
  set(BREWS.favourite, at(0, 1), {
    method_of_preparation: espresso.config.uuid,
    rating: 4,
    grind_weight: 18,
    brew_beverage_quantity: 37.2,
    brew_beverage_quantity_type: 'GR',
    brew_time: 27,
    grind_size: '2.4',
    brew_temperature: 93,
    note: 'Süß und rund, eine Spur zu lang gelaufen.',
  });
  set(BREWS.best, at(0, 6), {
    method_of_preparation: v60.config.uuid,
    rating: 0,
    grind_weight: 15,
    brew_quantity: 250,
    brew_quantity_type: 'GR',
    brew_time: 185,
    grind_size: '24',
    brew_temperature: 94,
  });
  set(BREWS.blend, at(14, 3), {
    method_of_preparation: espresso.config.uuid,
    rating: 0,
    grind_weight: 20,
    brew_beverage_quantity: 0,
    brew_quantity: 0,
    brew_time: 0,
    grind_size: '',
    brew_temperature: 0,
  });
  return {
    ...data,
    BREWS: brews,
    SETTINGS: [{ ...data.SETTINGS[0], language: 'de', theme_mode: 'DEVICE' }],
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

/** The heights of the cards and heads, top to bottom. */
function heights(scope: Locator | Page, cards: string, heads: string) {
  return scope.locator(`${cards}, ${heads}`).evaluateAll(
    (elements, card) =>
      elements
        .filter((element) => element.getBoundingClientRect().height > 1)
        .map((element) => ({
          kind: element.matches(card) ? 'card' : 'head',
          height: Math.round(element.getBoundingClientRect().height * 10) / 10,
        })),
    cards,
  );
}

async function startApp(page: Page, view: View): Promise<void> {
  await page.clock.install({ time: BEAN_TEST_NOW });
  await page.addInitScript(
    (level) => localStorage.setItem('CARD_LEVEL_BREWS', level),
    LEVEL[view],
  );
  await seedDatabase(page, dataSet());
  await page.goto('/');
  await openTab(page, 'Brühungen');
  await expect(page.locator(CARD).first()).toBeVisible();
  if (view === 'S-open') {
    await page.locator(`${CARD} button.head`).first().click();
    await expect(page.locator(`${CARD} .panel`).first()).toBeVisible();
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
  const name = `brew-card-views/${view}-${width}-${textScale}-${testInfo.project.name}`;
  const app = await measure(page, APP, conceptFile(`${name}-app`));
  const appHeights = await heights(
    page,
    CARD,
    'app-brew-day-head .day, app-brew-day-head .month:not(.visually-hidden)',
  );
  const [file, anchor] = (process.env['CONCEPT_PAGE'] ?? '').split('#');
  const { framePage, frame } = await openFrameIn(page, file, `#${anchor}`);
  const dark = testInfo.project.use.colorScheme === 'dark';
  for (const [key, value] of [
    ['stufe', view === 'S-open' ? 'S' : view],
    ['w', width],
    ['tf', textScale],
    ['mode', dark ? 'dark' : 'light'],
    ['days', '1'],
    ['recipe', 'zeile'],
    ['leer', 'strich'],
  ]) {
    await framePage
      .locator(`#${anchor} button[data-k="${key}"][data-v="${value}"]`)
      .click();
  }
  // The frame opens its first card; only "S-open" keeps it open.
  if (view !== 'S-open') {
    await frame.locator('.c[data-card="b1"] .ck').click();
  }
  const drawn = await measure(
    frame.locator('.ph'),
    FRAME,
    conceptFile(`${name}-frame`),
  );
  const frameHeights = await heights(frame.locator('.ph'), '.c', '.dh, .mh');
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
  await testInfo.attach(`brew-card-${view}`, {
    body,
    contentType: 'application/json',
  });
}

for (const view of ['K', 'S', 'A', 'S-open'] as const) {
  test(`brew card ${view} against the concept`, async ({ page }, testInfo) => {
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

    test(`brew card ${view} at 130 % on 320 and on the Pixel`, async ({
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

test('brew actions against the concept', async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  const project = testInfo.project.name;
  test.skip(project.includes('webkit'), 'measured in Chromium');
  await startApp(page, 'S-open');
  await waitForAnimations(page);
  await checkActions(
    page,
    testInfo,
    'brews',
    page.locator('app-brew-card').first(),
    frameWidth(project),
    project.includes('text200') ? '2' : '1',
  );
});

test.describe('actions at 130 %', () => {
  test.use({ textSize: '130%' });

  test('brew actions at 130 % on 320, 390 and the Pixel', async ({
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
        'brews',
        page.locator('app-brew-card').first(),
        width,
        '1.3',
      );
    }
  });
});
