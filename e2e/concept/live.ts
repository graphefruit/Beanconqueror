import { writeFileSync } from 'node:fs';

import type { Page, TestInfo } from '@playwright/test';

import { expect } from '../fixtures';
import {
  addPreparationMethod,
  BREW_TEST_START,
  chooseInBrewSelect,
  openAddBrew,
} from '../support/brew-form';
import { startWithFirstBrew } from '../support/first-brew';
import { waitForAnimations } from '../support/layout';
import { compare, type ScreenMeasure } from './compare';
import { conceptFile, measure, openFrame, type Targets } from './measure';

/** The live view of the app: header, measure row, graph and the bar "Brewing". */
export const LIVE_APP: Targets = {
  head: 'brew-flow ion-header ion-toolbar',
  title: 'brew-flow ion-header [role="heading"]',
  back: 'brew-flow ion-header ion-buttons[slot="start"] ion-button',
  view: 'brew-flow ion-header ion-buttons[slot="end"] ion-button',
  measure: 'brew-flow .measure',
  weight: 'brew-flow .measure .first .cell.big:not(.time)',
  time: 'brew-flow .measure .first .time, brew-flow .measure .first .waiting',
  cells: 'brew-flow .measure ul.side',
  cell: 'brew-flow .measure ul.side li.cell',
  cellLabel: 'brew-flow .measure ul.side li.cell .label',
  cellValue: 'brew-flow .measure ul.side li.cell .value',
  sources: 'brew-flow .measure .sources',
  graph: 'brew-flow .graph-host',
  bar: 'brew-flow app-brew-bar .line',
  barSide: 'brew-flow app-brew-bar .side',
  barMain: 'brew-flow app-brew-bar .main',
};

/** Parts of the live view whose boxes must stand still before it is measured. */
const LIVE_SETTLED = [
  'brew-flow ion-header',
  'brew-flow .measure .first .time',
  'brew-flow .graph-host',
  'brew-flow app-brew-bar .line',
];

/** The same parts in the concept's live view. */
export const LIVE_FRAME: Targets = {
  head: '.bq-live5-head',
  title: '.bq-live5-head h1, .bq-live5-head h2',
  back: '.bq-live5-head [data-bq="liveBack"]',
  view: '.bq-live5-head [data-bq="liveView"]',
  measure: '.bq-lv',
  weight: '.bq-lv-main:not(.bq-lv-main--end)',
  time: '.bq-lv-main--end',
  cells: '.bq-lv-cells',
  cell: '.bq-lv-cell',
  cellLabel: '.bq-lv-l',
  cellValue: '.bq-lv-v',
  sources: '.bq-lv-src',
  graph: '.bq-live5-graph',
  bar: '.bq-dock5',
  barSide: '.bq-dock5-side',
  barMain: '.bq-dock5-main',
};

/** The concept draws its 320 pt frames at the largest text size, 390 pt and the tablet at 100 %. */
const FRAME_TEXT_SIZE_320 = '200%';

/**
 * Opens the live view of an espresso brew from its form, before the start, with the app following
 * the browser's colour scheme and, at 320 pt, the text size of the frame. The web build pretends a
 * scale, a pressure and a temperature sensor.
 */
export async function openLiveView(
  page: Page,
  testInfo: TestInfo,
): Promise<void> {
  if (page.viewportSize()!.width <= 320) {
    await page.addInitScript((size) => {
      // WebKit runs init scripts before the root element exists.
      const apply = () => {
        document.documentElement.style.fontSize = size;
      };
      if (document.documentElement) {
        apply();
      } else {
        document.addEventListener('readystatechange', apply, { once: true });
      }
    }, FRAME_TEXT_SIZE_320);
  }
  await page.clock.install({ time: BREW_TEST_START });
  await startWithFirstBrew(page, BREW_TEST_START, (data) => {
    Object.assign(data.SETTINGS[0], { theme_mode: 'DEVICE' });
  });
  const dark = testInfo.project.use.colorScheme === 'dark';
  await expect(page.locator('html')).toHaveClass(
    dark ? /ion-palette-dark/ : /^(?!.*ion-palette-dark)/,
  );
  await addPreparationMethod(page, 'Espresso Machine');
  await openAddBrew(page);
  await chooseInBrewSelect(page, 'Preparation', 'Espresso Machine');
  await page.getByRole('button', { name: 'Maximize flow graph' }).click();
  await expect(
    page.getByRole('button', { name: 'Back to the brew' }),
  ).toBeVisible();
  await settle(page, LIVE_SETTLED);
}

/**
 * Waits until the boxes of `selectors` are shown and stay where they are for a quarter of a second:
 * Ionic moves a modal in after `document.getAnimations()` is already empty.
 */
export async function settle(page: Page, selectors: string[]): Promise<void> {
  await waitForAnimations(page);
  let last = '';
  await expect
    .poll(
      async () => {
        const boxes = await page.evaluate(
          (list) =>
            list.map((selector) => {
              const box = document
                .querySelector(selector)
                ?.getBoundingClientRect();
              return box && box.height > 0
                ? [box.x, box.y, box.width, box.height].map(Math.round)
                : null;
            }),
          selectors,
        );
        const now = JSON.stringify(boxes);
        const steady = now === last && !boxes.includes(null);
        last = now;
        return steady;
      },
      { intervals: [250] },
    )
    .toBe(true);
}

/** Starts the timer in the live view and lets the shot run `seconds`. */
export async function runShot(page: Page, seconds: number): Promise<void> {
  await page.getByRole('button', { name: 'Start timer' }).click();
  await expect(page.getByRole('button', { name: /^Done\b/ })).toBeVisible();
  await page.clock.fastForward(seconds * 1000);
  await settle(page, LIVE_SETTLED);
}

/**
 * Lets the shot run on until the measure row shows four values: "Coffee Brew Time" joins it once
 * the simulated scale reports the first drip, as in the frame with four values.
 */
export async function runUntilFourValues(page: Page): Promise<void> {
  const values = page.locator('brew-flow .measure ul.side li');
  await expect
    .poll(
      async () => {
        const count = await values.count();
        if (count < 4) {
          await page.clock.fastForward(1000);
        }
        return count;
      },
      { timeout: 30_000 },
    )
    .toBe(4);
  await settle(page, LIVE_SETTLED);
}

/** The screen key of `base` for the viewport: phone widths 320 and 390, else the tablet. */
export function screenKey(page: Page, base: string): string {
  const width = page.viewportSize()!.width;
  return `${base}-${width <= 390 ? width : 'tablet'}`;
}

/**
 * Measures the app, and the frame of `screen` when there is one, and writes measures, pictures and
 * the deviations under `name/<project>`. Returns both measures.
 */
export async function measureAgainstFrame(
  page: Page,
  testInfo: TestInfo,
  name: string,
  app: Targets,
  drawn: Targets,
  screen: string | null,
): Promise<{ app: ScreenMeasure; frame: ScreenMeasure | null }> {
  const file = `${name}/${testInfo.project.name}`;
  const inApp = await measure(page, app, conceptFile(`${file}-app`));
  if (!screen) {
    return { app: inApp, frame: null };
  }
  const { framePage, frame } = await openFrame(page, screen);
  const inFrame = await measure(frame, drawn, conceptFile(`${file}-frame`));
  await framePage.close();
  const body = `${JSON.stringify(compare(inApp, inFrame), null, 2)}\n`;
  writeFileSync(conceptFile(`${file}-deviations.json`), body);
  await testInfo.attach('deviations', {
    body,
    contentType: 'application/json',
  });
  return { app: inApp, frame: inFrame };
}
