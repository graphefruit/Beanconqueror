import { writeFileSync } from 'node:fs';

import type { Locator, Page, TestInfo } from '@playwright/test';

import { expect } from '../fixtures';
import { waitForAnimations } from '../support/layout';
import type { ScreenMeasure } from './compare';
import { conceptFile, measure, openFrameIn } from './measure';

/**
 * The actions of a card against the concept: the bar at the end of an
 * opened card (main action and "…" wrap together) and the sheet "More
 * actions" of "…". The app is measured as the caller left it, with the card
 * to measure opened; the frames come from CONCEPT_PAGE's file: the bar from
 * `#r-aktionen-ort`, the sheet of a bean from `#r-aktionen`, that of a brew
 * from `#r-aktionen-b`.
 */

type List = 'beans' | 'brews';

const SHEET_FRAME: Record<List, string> = {
  beans: 'r-aktionen',
  brews: 'r-aktionen-b',
};

const ROW = {
  row: '.actions',
  edit: '.actions > .pill',
  main: '.end .pill',
  more: '.more',
};

const FRAME_ROW = {
  row: '.c.open .kz',
  edit: '.c.open .kz .ed',
  main: '.c.open .kz .pri',
  more: '.c.open .kz .dots',
};

const SHEET = {
  sheet: 'ion-modal.bq-action-sheet .modal-wrapper',
  title: 'ion-modal.bq-action-sheet app-sheet-head h1',
  sub: 'ion-modal.bq-action-sheet .subtitle',
  first: 'ion-modal.bq-action-sheet [role="menuitem"]',
  delete: 'ion-modal.bq-action-sheet [role="menuitem"].danger',
};

const FRAME_SHEET = {
  sheet: '.sheet',
  title: '.sheet h4',
  sub: '.sheet h4 .shs',
  first: '.sheet [role="menuitem"]',
  delete: '.sheet [role="menuitem"].del',
};

/** Whether "…" stands in a line of its own, below the main action. */
function moreAlone(row: ScreenMeasure): boolean {
  const main = row['main'];
  const more = row['more'];
  return !!main && !!more && more.y >= main.y + main.height - 1;
}

/** Heights and places that the comparison names, rounded to 0.1. */
function rowFacts(row: ScreenMeasure) {
  const box = (name: string) => row[name] ?? undefined;
  const r = (value: number | undefined) =>
    value === undefined ? null : Math.round(value * 10) / 10;
  return {
    rowHeight: r(box('row')?.height),
    lines: new Set(
      ['edit', 'main', 'more'].map((name) => Math.round(box(name)?.y ?? -1)),
    ).size,
    moreAlone: moreAlone(row),
    gapMainMore: r(
      (box('more')?.x ?? 0) -
        ((box('main')?.x ?? 0) + (box('main')?.width ?? 0)),
    ),
    mainHeight: r(box('main')?.height),
  };
}

function sheetFacts(sheet: ScreenMeasure, entries: number, bottom: number) {
  const box = (name: string) => sheet[name] ?? undefined;
  const del = box('delete');
  return {
    entries,
    sheetHeight: box('sheet')?.height ?? null,
    titleToFirst:
      (box('first')?.y ?? 0) -
      ((box('title')?.y ?? 0) + (box('title')?.height ?? 0)),
    entryHeight: box('first')?.height ?? null,
    titleFont: sheet['title']?.fontSize ?? null,
    hasSubline: !!sheet['sub'],
    deleteShown: !!del && del.y + del.height <= bottom + 0.5,
  };
}

async function setFrame(
  framePage: Page,
  anchor: string,
  settings: readonly (readonly [string, string])[],
): Promise<void> {
  for (const [key, value] of settings) {
    const button = framePage.locator(
      `#${anchor} button[data-k="${key}"][data-v="${value}"]`,
    );
    if ((await button.count()) > 0) {
      await button.click();
    }
  }
}

/**
 * Measures the bar of the opened card in `card` and its sheet in the app,
 * then the same in the frames at `width` ('320', '390', 'px', '1024') and
 * `textScale` ('1', '1.3', '2'); writes both and their facts to
 * CONCEPT_DIR. Fails where "…" stands alone in the app.
 */
export async function checkActions(
  page: Page,
  testInfo: TestInfo,
  list: List,
  card: Locator,
  width: string,
  textScale: string,
): Promise<void> {
  const name = `card-actions/${list}-${width}-${textScale}-${testInfo.project.name}`;
  const actions = card.locator('app-card-actions');
  await actions.scrollIntoViewIfNeeded();
  const appRow = await measure(actions, ROW, conceptFile(`${name}-row-app`));
  await actions.locator('.more').click();
  const appEntries = page.locator(SHEET.first);
  await expect(appEntries.first()).toBeVisible();
  // Measured once the sheet stands still: it slides up.
  await waitForAnimations(page);
  const wrapper = page.locator(SHEET.sheet);
  let last = '';
  await expect
    .poll(async () => {
      const now = JSON.stringify(await wrapper.boundingBox());
      const still = now === last;
      last = now;
      return still;
    })
    .toBe(true);
  const appSheet = await measure(page, SHEET, conceptFile(`${name}-sheet-app`));
  const viewport = page.viewportSize()!;
  const app = {
    row: rowFacts(appRow),
    sheet: sheetFacts(appSheet, await appEntries.count(), viewport.height),
  };
  await page.keyboard.press('Escape');
  await expect(appEntries).toHaveCount(0);

  const [file] = (process.env['CONCEPT_PAGE'] ?? '').split('#');
  const dark = testInfo.project.use.colorScheme === 'dark';
  const common = [
    ['list', list],
    ['w', width],
    ['tf', textScale],
    ['mode', dark ? 'dark' : 'light'],
  ] as const;
  const { framePage, frame } = await openFrameIn(page, file, '#r-aktionen-ort');
  await setFrame(framePage, 'r-aktionen-ort', [['act', 'gruppe'], ...common]);
  if ((await frame.locator('.c.open').count()) === 0) {
    await frame.locator('.c .ck').first().click();
  }
  const frameRow = await measure(
    frame.locator('.ph'),
    FRAME_ROW,
    conceptFile(`${name}-row-frame`),
  );
  const sheetAnchor = SHEET_FRAME[list];
  const sheetFrame = framePage.locator(`#${sheetAnchor}`);
  await sheetFrame.scrollIntoViewIfNeeded();
  await setFrame(framePage, sheetAnchor, common);
  const frameSheet = await measure(
    sheetFrame.locator('.ph'),
    FRAME_SHEET,
    conceptFile(`${name}-sheet-frame`),
  );
  const phone = await sheetFrame.locator('.ph').boundingBox();
  const drawn = {
    row: rowFacts(frameRow),
    sheet: sheetFacts(
      frameSheet,
      await sheetFrame.locator(FRAME_SHEET.first).count(),
      phone?.height ?? 0,
    ),
  };
  await framePage.close();
  await page.bringToFront();

  const body = `${JSON.stringify({ app, frame: drawn }, null, 2)}\n`;
  writeFileSync(conceptFile(`${name}-facts.json`), body);
  await testInfo.attach(`actions-${list}`, {
    body,
    contentType: 'application/json',
  });
  expect(app.row.moreAlone, '"…" alone in a line').toBe(false);
}
