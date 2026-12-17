import { writeFileSync } from 'node:fs';

import type { Page, TestInfo } from '@playwright/test';

import { expect, test } from '../fixtures';
import { waitForAnimations } from '../support/layout';
import { showScreen } from '../support/navigation';
import {
  createPreparationDataSet,
  PREPARATIONS,
  startAppWith,
} from '../support/preparations';
import { compare } from './compare';
import { conceptFile, measure, openFrame, type Targets } from './measure';

/**
 * The views of the brew card (page "Views", the tabs "Form · Card" of the
 * fields of a method) against the frames of the concept, in German as the
 * frames are drawn. Each state is measured at every width; it is compared
 * where the concept draws it (390, 320 at 200 %, the tablet across).
 */

/** The elements of the app, found only on the page shown on top. */
const APP_ELEMENTS: Targets = {
  title: 'ion-header [role="heading"]',
  pageTabs: '.page-tabs ion-segment',
  segment: '.segment ion-segment',
  note: 'app-brew-card-levels .derived',
  levelHead: 'app-card-level-list h2',
  levelDown: 'app-card-level-list button.down',
  levelRows: 'app-card-level-list ion-list',
  levelRow: 'app-card-level-list ion-item',
  lead: 'p.bq-lead',
  sectionTitle: 'app-section-title h2',
  rows: 'app-card-views-page ion-list.bq-rows',
  row: 'app-card-views-page ion-list.bq-rows ion-item',
  previewTitle: 'app-brew-card-preview h2',
  chips: 'app-brew-card-preview app-chip-group',
  card: 'app-brew-card-preview app-list-row',
  formRow: 'app-brew-field-list ion-item',
};

/** `APP_ELEMENTS` within the dialog on top, else within the page shown. */
function appTargets(inDialog: boolean): Targets {
  const scope = inDialog
    ? 'ion-modal .ion-page'
    : 'ion-router-outlet .ion-page:not(.ion-page-hidden)';
  return Object.fromEntries(
    Object.entries(APP_ELEMENTS).map(([name, selector]) => [
      name,
      `${scope} ${selector}`,
    ]),
  );
}

const IN_FRAME: Targets = {
  title: 'h1',
  pageTabs: '.av-tabs',
  segment: '.av-seg',
  note: '.av-cap',
  levelHead: 'h2.av-sh',
  levelDown: '.av-clr',
  levelRows: '.av-lvl .bq-rows',
  levelRow: '.av-lvl .bq-row',
  lead: '.av-cap',
  sectionTitle: 'h2.av-sh',
  rows: '.bq-rows',
  row: '.bq-navrow',
  previewTitle: 'h2.av-pvl',
  chips: '.av-chips',
  card: '.av-pvc > *',
  formRow: '.bq-fe5-row',
};

type State =
  | 'ansichten'
  | 'karte'
  | 'toast'
  | 'ende'
  | 'formular'
  | 'vorschau'
  | 'leer'
  | 'bestand'
  | 'tablet-200';

/** The frame of a state at the width of the project, where the concept draws one. */
function frameOf(testInfo: TestInfo, state: State): string | undefined {
  const project = testInfo.project.name;
  if (project.startsWith('tablet-landscape')) {
    return state === 'karte' ? 'card-level-e-tablet' : undefined;
  }
  if (project.startsWith('320-chromium-text200')) {
    return state === 'karte'
      ? 'card-level-e-320'
      : state === 'vorschau'
        ? 'card-level-e-320v'
        : undefined;
  }
  return project.startsWith('390') ? `card-level-e-${state}` : undefined;
}

async function check(
  page: Page,
  testInfo: TestInfo,
  state: State,
): Promise<void> {
  await waitForAnimations(page);
  const name = `card-level-editor/${state}-${testInfo.project.name}`;
  const app = await measure(
    page,
    appTargets(state !== 'ansichten'),
    conceptFile(`${name}-app`),
  );
  expect(app['title'], 'the app is measured').not.toBeNull();
  const screen = frameOf(testInfo, state);
  if (!screen) {
    return;
  }
  const { framePage, frame } = await openFrame(page, screen);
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

/** The six values of the card of the espresso machine, as in the frames. */
const ON_THE_CARD = [
  'rating',
  'grind_weight',
  'brew_beverage_quantity',
  'brew_time',
  'grind_size',
  'brew_temperature',
];

/**
 * As the frames: the espresso machine with own fields and six values on the
 * card; the V60 follows the template, which has more than six from before.
 */
function dataSet(): object {
  const data = createPreparationDataSet();
  const settings = data.SETTINGS[0] as unknown as Record<string, unknown>;
  const card = (settings['visible_list_view_parameters'] ?? {}) as Record<
    string,
    boolean
  >;
  const own = {
    manage_parameters: settings['manage_parameters'],
    default_last_coffee_parameters: settings['default_last_coffee_parameters'],
    repeat_coffee_parameters: settings['repeat_coffee_parameters'],
    brew_order: settings['brew_order'],
    visible_list_view_parameters: Object.fromEntries(
      [...new Set([...Object.keys(card), ...ON_THE_CARD])].map((key) => [
        key,
        ON_THE_CARD.includes(key),
      ]),
    ),
  };
  return {
    ...data,
    PREPARATION: data.PREPARATION.map((preparation) =>
      preparation.name === PREPARATIONS.espresso
        ? { ...preparation, ...own, use_custom_parameters: true }
        : preparation,
    ),
    // German as the frames; the theme follows the scheme of the project.
    SETTINGS: [{ ...settings, language: 'de', theme_mode: 'DEVICE' }],
  };
}

async function start(page: Page): Promise<void> {
  await startAppWith(page, dataSet());
  await expect(page.getByRole('heading', { name: 'Übersicht' })).toBeVisible();
  // Measured in German, where the way through the brew list has other names.
  await showScreen(page, '/home/brews/card-views');
  await expect(
    page.getByRole('heading', { name: 'Ansichten', level: 1 }),
  ).toBeVisible();
}

async function openMethod(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: new RegExp(`^${name} `) }).click();
  await expect(
    page.getByRole('tab', { name: 'Karte', exact: true }),
  ).toHaveAttribute('aria-selected', 'true');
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

async function scrollTo(page: Page, heading: RegExp): Promise<void> {
  await page.getByRole('heading', { name: heading }).scrollIntoViewIfNeeded();
  await page
    .getByRole('heading', { name: heading })
    .evaluate((element) => element.scrollIntoView({ block: 'start' }));
}

test('views of the brew card against the concept frames', async ({
  page,
}, testInfo) => {
  test.setTimeout(300_000);
  await start(page);
  const dark = testInfo.project.use.colorScheme === 'dark';
  await expect(page.locator('html')).toHaveClass(
    dark ? /ion-palette-dark/ : /^(?!.*ion-palette-dark)/,
  );
  await check(page, testInfo, 'ansichten');

  const back = () =>
    page.getByRole('button', { name: 'Zurück' }).first().click();

  // The espresso machine: own fields, six values on the card, a brew.
  await openMethod(page, PREPARATIONS.espresso);
  await check(page, testInfo, 'karte');
  if (testInfo.project.name.startsWith('tablet')) {
    // Side by side up to 150 % text, also in the narrowest split window;
    // from 200 % the preview goes below the list.
    const columns = async (text: string): Promise<number> => {
      await page.evaluate((size) => {
        document.documentElement.style.fontSize = size;
      }, text);
      return (
        await page
          .locator('ion-modal app-fields-preview-split .side-by-side')
          .evaluate((grid) => getComputedStyle(grid).gridTemplateColumns)
      ).split(' ').length;
    };
    const wide = page.viewportSize()!;
    await page.setViewportSize({ width: 900, height: wide.height });
    expect(await columns('')).toBe(2);
    expect(await columns('150%')).toBe(2);
    await page.setViewportSize(wide);
    expect(await columns('150%')).toBe(2);
    expect(await columns('200%')).toBe(1);
    await check(page, testInfo, 'tablet-200');
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '';
    });
  }
  if (!testInfo.project.name.startsWith('tablet')) {
    await tab(page, 'Vorschau');
    await check(page, testInfo, 'vorschau');
    // As the frame: the card on the page gutter of 16, once, as in the list.
    const box = await page
      .locator('ion-modal app-brew-card-preview app-list-row')
      .boundingBox();
    const width = page.viewportSize()!.width;
    expect(box?.x).toBeCloseTo(16, 0);
    expect(box?.width).toBeCloseTo(width - 32, 0);
    await tab(page, 'Felder');
  }
  await scrollTo(page, /^Nicht auf der Karte,/);
  await check(page, testInfo, 'ende');
  await tab(page, 'Formular');
  await check(page, testInfo, 'formular');
  await tab(page, 'Karte');
  await page
    .getByRole('button', {
      name: 'Alle aus Standard eine Stufe tiefer, nach Ausführlich',
    })
    .click();
  await expect(
    page.getByRole('status').filter({ hasText: 'verschoben' }),
  ).toBeVisible();
  await check(page, testInfo, 'toast');
  await back();

  // The V60 follows the template, which has more than six from before.
  await openMethod(page, PREPARATIONS.v60);
  await scrollTo(page, /^Standard,/);
  await check(page, testInfo, 'bestand');
  await back();

  // No brew yet: examples.
  await openMethod(page, PREPARATIONS.jebena);
  if (!testInfo.project.name.startsWith('tablet')) {
    await tab(page, 'Vorschau');
  }
  await check(page, testInfo, 'leer');
});
