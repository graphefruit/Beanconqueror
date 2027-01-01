import { writeFileSync } from 'node:fs';

import type { Page, TestInfo } from '@playwright/test';

import { expect, test } from '../fixtures';
import { createBeanDataSet } from '../support/bean-data';
import { BEAN_TEST_NOW } from '../support/beans';
import { createBrewListDataSet } from '../support/brew-list';
import { waitForAnimations } from '../support/layout';
import { openTab } from '../support/navigation';
import { seedDatabase } from '../support/seed';
import type { ElementMeasure, ScreenMeasure } from './compare';
import { conceptFile, measure, openFrameIn, type Targets } from './measure';

/**
 * The skeleton of the brew and the bean card (head, marks, line, grid of
 * values) against the list frames of the concept, card by card: every box
 * relative to its card. Run with CONCEPT_FRAMES on the folder of the
 * concept and CONCEPT_PAGE on the page and frame of its list cards
 * (`file.html#anchor`).
 */

type List = 'brews' | 'beans';

const APP_CARD: Record<List, string> = {
  brews: 'app-brew-card app-list-row',
  beans: 'app-bean-card app-list-row',
};

// A bean card has its heart to tap, a brew card only looks at it.
const APP_HEART: Record<List, string> = {
  brews: 'app-card-favourite-mark',
  beans: '.heart',
};

function appTargets(list: List): Targets {
  const card = APP_CARD[list];
  return {
    card,
    tile: `${card} app-thumb`,
    title: `${card} .title`,
    sub: `${card} .sub`,
    marks: `${card} .marks`,
    heart: `${card} .marks ${APP_HEART[list]}`,
    chevron: `${card} .marks .chevron`,
    line: `${card} .rule`,
    grid: `${card} app-card-values dl`,
    cell1: `${card} .bq-card-value:nth-child(1)`,
    cell2: `${card} .bq-card-value:nth-child(2)`,
    label: `${card} .bq-card-value-label`,
    number: `${card} .bq-card-value-text.figure`,
    unit: `${card} .bq-card-value-text .unit`,
    text: `${card} .bq-card-value-text:not(.figure)`,
  };
}

const FRAME: Targets = {
  card: '.c',
  tile: '.c .tile',
  title: '.c .tt',
  sub: '.c .st',
  marks: '.c .hr',
  heart: '.c .fav',
  chevron: '.c .chev',
  line: '.c .ln',
  grid: '.c .g',
  cell1: '.c .g > div:nth-child(1)',
  cell2: '.c .g > div:nth-child(2)',
  label: '.c .g dt',
  number: '.c .g dd.nm',
  unit: '.c .g dd .un',
  text: '.c .g dd.tx',
};

/** Each box relative to the top left corner of its card. */
function relative(screen: ScreenMeasure): Record<string, object | null> {
  const card = screen['card'];
  return Object.fromEntries(
    Object.entries(screen).map(
      ([name, box]: [string, ElementMeasure | null]) => [
        name,
        box && card
          ? {
              x: Math.round((box.x - card.x) * 10) / 10,
              y: Math.round((box.y - card.y) * 10) / 10,
              width: box.width,
              height: box.height,
              fontSize: box.fontSize,
              fontWeight: box.fontWeight,
              color: box.color,
              background: box.background,
            }
          : null,
      ],
    ),
  );
}

async function startApp(page: Page, list: List): Promise<void> {
  const data =
    list === 'brews'
      ? (createBrewListDataSet() as { SETTINGS: object[] })
      : createBeanDataSet({ now: BEAN_TEST_NOW });
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, {
    ...data,
    SETTINGS: [{ ...data.SETTINGS[0], language: 'de', theme_mode: 'DEVICE' }],
  });
  await page.goto('/');
  await openTab(page, list === 'brews' ? 'Brühungen' : 'Bohnen');
  await expect(page.locator(APP_CARD[list]).first()).toBeVisible();
}

async function check(
  page: Page,
  testInfo: TestInfo,
  list: List,
  frameWidth: string,
  textScale: string,
): Promise<void> {
  await startApp(page, list);
  await waitForAnimations(page);
  const name = `card-skeleton/${list}-${frameWidth}-${textScale}-${testInfo.project.name}`;
  const app = await measure(page, appTargets(list), conceptFile(`${name}-app`));
  const appEdge = await page
    .locator(APP_CARD[list])
    .first()
    .evaluate((card) => ({
      shadow: getComputedStyle(card).boxShadow,
      line: getComputedStyle(card.querySelector('.rule') ?? card)
        .backgroundColor,
      columns: ((grid: Element) =>
        getComputedStyle(grid).display === 'grid'
          ? getComputedStyle(grid).gridTemplateColumns.split(' ').length
          : 1)(card.querySelector('app-card-values dl') ?? card),
      arrowTop: card.querySelector('.marks .chevron')?.getBoundingClientRect()
        .top,
    }));
  const [file, anchor] = (process.env['CONCEPT_PAGE'] ?? '').split('#');
  const { framePage, frame } = await openFrameIn(page, file, `#${anchor}`);
  const dark = testInfo.project.use.colorScheme === 'dark';
  for (const [key, value] of [
    ['list', list],
    ['w', frameWidth],
    ['tf', textScale],
    ['mode', dark ? 'dark' : 'light'],
  ]) {
    await framePage
      .locator(`#${anchor} button[data-k="${key}"][data-v="${value}"]`)
      .click();
  }
  const drawn = await measure(
    frame.locator('.ph'),
    FRAME,
    conceptFile(`${name}-frame`),
  );
  const frameEdge = await frame
    .locator('.ph .c')
    .first()
    .evaluate((card) => ({
      shadow: getComputedStyle(card).boxShadow,
      line: getComputedStyle(card.querySelector('.ln') ?? card).backgroundColor,
      columns: getComputedStyle(
        card.querySelector('.g') ?? card,
      ).gridTemplateColumns.split(' ').length,
    }));
  await framePage.close();
  await page.bringToFront();
  const body = `${JSON.stringify({ app: relative(app), frame: relative(drawn), appEdge, frameEdge }, null, 2)}\n`;
  writeFileSync(conceptFile(`${name}-relative.json`), body);
  await testInfo.attach(`skeleton-${list}`, {
    body,
    contentType: 'application/json',
  });
}

for (const list of ['brews', 'beans'] as const) {
  test(`skeleton of the ${list} card against the concept`, async ({
    page,
  }, testInfo) => {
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
      list,
      width,
      project.includes('text200') ? '2' : '1',
    );
  });

  test.describe('Pixel 2 XL at 130 %', () => {
    test.use({ viewport: { width: 411, height: 823 }, textSize: '130%' });

    test(`skeleton of the ${list} card on the Pixel`, async ({
      page,
    }, testInfo) => {
      test.setTimeout(180_000);
      test.skip(
        !testInfo.project.name.startsWith('390-chromium'),
        'one phone of 411',
      );
      await check(page, testInfo, list, 'px', '1.3');
    });
  });
}
