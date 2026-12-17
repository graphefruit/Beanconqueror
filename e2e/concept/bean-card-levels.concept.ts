import { writeFileSync } from 'node:fs';

import type { Page, TestInfo } from '@playwright/test';

import { expect, test } from '../fixtures';
import { createBeanDataSet } from '../support/bean-data';
import { BEAN_TEST_NOW } from '../support/beans';
import { waitForAnimations } from '../support/layout';
import { showScreen } from '../support/navigation';
import { seedDatabase } from '../support/seed';
import { compare } from './compare';
import { conceptFile, measure, openFrame, type Targets } from './measure';
import { settledSheet } from './sheet';

/**
 * Fields › Beans › On the card (the views of the bean card) against the
 * frame of the concept, in German as the frames are drawn. Each state is
 * pictured at every width; the top of the list is compared at 390, where
 * the concept draws it.
 */

const APP: Targets = {
  title: 'ion-header [role="heading"]',
  segment: '.segment ion-segment',
  levelHead: 'app-card-level-list h2',
  levelDown: 'app-card-level-list button.down',
  levelNote: 'app-card-level-list .note',
  levelRows: 'app-card-level-list ion-list',
  levelRow: 'app-card-level-list ion-item',
  rowName: 'app-card-level-list ion-item .name',
  rowHint: 'app-card-level-list ion-item .hint',
  previewTitle: 'app-bean-card-preview h2',
  chips: 'app-bean-card-preview app-chip-group',
  card: 'app-bean-card-preview app-list-row',
};
/** The sheet of a value, on top of the page. */
const SHEET: Targets = {
  title: 'ion-modal [role="heading"][aria-level="1"], ion-modal h1',
  sub: 'ion-modal app-sheet-head .sub',
  legend: 'ion-modal .bq-section-title',
  rows: 'ion-modal ion-list',
  row: 'ion-modal ion-item',
};
const IN_FRAME: Targets = {
  title: 'h1',
  segment: '.av-seg',
  levelHead: 'h2.av-sh',
  levelDown: '.av-clr',
  levelNote: '.av-lvl .av-cap',
  levelRows: '.av-lvl .bq-rows',
  levelRow: '.av-lvl .bq-row',
  rowName: '.av-lvl .bq-fe5-name',
  rowHint: '.av-lvl .bq-fe5-sub',
  previewTitle: 'h2.av-pvl',
  chips: '.av-chips',
  card: '.av-pvc > *',
};

type State =
  'karte' | 'ende' | 'blatt' | 'vorschau' | 'vorschau-leer' | 'tablet-200';

/** The six values of the frame, the age in compact, and its detailed ones. */
const CARD = [
  'roaster',
  'country',
  'weight',
  'rating',
  'roastingDate',
  'roast_range',
];
const DETAILED = [
  'bean_roasting_type',
  'cost',
  'aromatics',
  'region',
  'variety',
  'processing',
];

async function check(
  page: Page,
  testInfo: TestInfo,
  state: State,
): Promise<void> {
  await waitForAnimations(page);
  const name = `bean-card-levels/${state}-${testInfo.project.name}`;
  const app = await measure(
    page,
    state === 'blatt' ? SHEET : APP,
    conceptFile(`${name}-app`),
  );
  expect(app['title'], 'the app is measured').not.toBeNull();
  if (state !== 'karte' || !testInfo.project.name.startsWith('390')) {
    return;
  }
  const { framePage, frame } = await openFrame(page, 'card-level-e-bohne');
  const drawn = await measure(frame, IN_FRAME, conceptFile(`${name}-frame`));
  await framePage.close();
  // A page in the background draws no frames, so clicks would wait for it.
  await page.bringToFront();
  const body = `${JSON.stringify(compare(app, drawn), null, 2)}\n`;
  writeFileSync(conceptFile(`${name}-deviations.json`), body);
  await testInfo.attach(`deviations-${state}`, {
    body,
    contentType: 'application/json',
  });
}

/** The page of the bean card; `beans: false` starts without a bean or a brew. */
async function start(page: Page, beans = true): Promise<void> {
  const data = createBeanDataSet({ now: BEAN_TEST_NOW });
  const switches = data.SETTINGS[0].bean_visible_list_view_parameters;
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, {
    ...data,
    ...(beans ? {} : { BEANS: [], BREWS: [] }),
    // German as the frames; the theme follows the scheme of the project.
    SETTINGS: [
      {
        ...data.SETTINGS[0],
        language: 'de',
        theme_mode: 'DEVICE',
        bean_manage_parameters: { bean_information: true },
        bean_visible_list_view_parameters: {
          ...Object.fromEntries(
            Object.keys(switches).map((key) => [key, CARD.includes(key)]),
          ),
          ...Object.fromEntries(CARD.map((key) => [key, true])),
        },
        bean_card_view: { detailed: DETAILED },
      },
    ],
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Übersicht' })).toBeVisible();
  await showScreen(page, '/home/profile/fields/beans/card');
  await expect(
    page.getByRole('heading', { name: 'Bohnenkarte', level: 1 }),
  ).toBeVisible();
}

/**
 * Chooses a tab by keyboard. Its host takes a tap, which Playwright reports
 * as covering the button inside it.
 */
async function tab(page: Page, name: string): Promise<void> {
  const chosen = page.getByRole('tab', { name, exact: true });
  await chosen.focus();
  await page.keyboard.press('Enter');
  await expect(chosen).toHaveAttribute('aria-selected', 'true');
}

test('views of the bean card against the concept frame', async ({
  page,
}, testInfo) => {
  test.setTimeout(300_000);
  await start(page);
  const dark = testInfo.project.use.colorScheme === 'dark';
  await expect(page.locator('html')).toHaveClass(
    dark ? /ion-palette-dark/ : /^(?!.*ion-palette-dark)/,
  );
  await check(page, testInfo, 'karte');
  if (testInfo.project.name.startsWith('tablet')) {
    // At 200 % text the preview goes below the list.
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    const columns = await page
      .locator('app-fields-preview-split .side-by-side')
      .evaluate((grid) => getComputedStyle(grid).gridTemplateColumns);
    expect(columns.split(' ')).toHaveLength(1);
    await check(page, testInfo, 'tablet-200');
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '';
    });
  }

  await page
    .getByRole('heading', { name: /^Nicht auf der Karte,/ })
    .evaluate((element) => element.scrollIntoView({ block: 'start' }));
  await check(page, testInfo, 'ende');

  // The sheet of a value with a fixed place, once it stands.
  await page.getByRole('button', { name: /^Herkunftsland,/ }).click();
  await settledSheet(page);
  await check(page, testInfo, 'blatt');
  await page.keyboard.press('Escape');
  await expect(
    page.getByRole('heading', { name: 'Herkunftsland', level: 1 }),
  ).toBeHidden();

  if (!testInfo.project.name.startsWith('tablet')) {
    await tab(page, 'Vorschau');
  }
  await check(page, testInfo, 'vorschau');
  if (!testInfo.project.name.startsWith('tablet')) {
    // As the frame: the card on the page gutter of 16, once, as in the list.
    const box = await page
      .locator('app-bean-card-preview app-list-row')
      .boundingBox();
    const width = page.viewportSize()!.width;
    expect(box?.x).toBeCloseTo(16, 0);
    expect(box?.width).toBeCloseTo(width - 32, 0);
  }
});

test('preview of the bean card without a bean', async ({ page }, testInfo) => {
  await start(page, false);
  if (!testInfo.project.name.startsWith('tablet')) {
    await tab(page, 'Vorschau');
  }
  // Example values: said above the card, its edge dashed.
  await expect(
    page.getByText('Noch keine Bohne – die Vorschau zeigt Beispielwerte.'),
  ).toBeVisible();
  await expect(
    page.locator('app-bean-card-preview app-list-row.bq-sample-card'),
  ).toBeVisible();
  await check(page, testInfo, 'vorschau-leer');
});
