import { writeFileSync } from 'node:fs';

import {
  expect,
  type Locator,
  type Page,
  type TestInfo,
} from '@playwright/test';

import type { ScreenMeasure } from './compare';
import { conceptFile, measure, openFrame, type Targets } from './measure';

/**
 * Concept checks of sheets: the head against the sheet of the current concept (title on the start
 * side, "✕" at the end), the content against the frame drawn for the mask. Sheets differ in
 * height and the frames in width, so every length is taken from the edges of the sheet: `start`
 * and `end` from its sides, `top` from the bottom of its head, `bottom` from its foot edge.
 */

/** One measured length, size or colour of a sheet, keyed `element.property`. */
export type SheetMetrics = Record<string, number | string>;

export interface SheetDeviation {
  readonly metric: string;
  readonly app: number | string | null;
  readonly frame: number | string | null;
}

/** The ion-modal of the sheet shown on top; sheets are siblings, the newest last. */
const TOP_SHEET = 'ion-modal.bq-sheet:last-of-type';

export function topSheet(page: Page): Locator {
  return page.locator(TOP_SHEET);
}

/** The parts every sheet of the app has; `sheet` is the surface, `head` its head. */
export const APP_SHEET: Targets = {
  sheet: '.modal-wrapper',
  head: 'app-sheet-head',
  title: 'app-sheet-head h1',
  close: 'app-sheet-head button.close',
  foot: 'ion-footer',
};

/** The same parts in a sheet of the concept (V3/V4 `.bq-head--sheet`, V5 `.bq-sheet5-*`). */
/** A sheet of the concept, not the page behind it. */
export const DIALOG = '.bq-sheet:is([role="dialog"], [role="alertdialog"])';

export const FRAME_SHEET: Targets = {
  sheet: DIALOG,
  head: `${DIALOG} :is(.bq-sheet5-head, .bq-head--sheet, .bq-head)`,
  title: `${DIALOG} :is(.bq-sheet5-title, .bq-head--sheet > :is(h1, h2), .bq-head > :is(h1, h2))`,
  close: `${DIALOG} :is(.bq-sheet5-x, .bq-head--sheet > button.bq-icon, .bq-head > button.bq-icon)`,
  foot: `${DIALOG} :is(.bq-sheet5-foot, .bq-fsheet-foot)`,
};

/** The scrolling body of a sheet of the concept, in all its versions. */
export const FRAME_BODY = `${DIALOG} :is(.bq-sheet5-body, .bq-fsheet-body, .sbody)`;

const HEAD_PARTS = new Set(['sheet', 'head', 'title', 'close']);

const round = (value: number) => Math.round(value * 10) / 10;

/**
 * The lengths of a measured sheet from its edges. The head: its offset and height, the
 * title's start, size and weight, the side and size of "✕". Content: start, end, offset below
 * the head, height, type and colour. With `head: false` only the content.
 */
export function sheetMetrics(
  measured: ScreenMeasure,
  { head = true }: { head?: boolean } = {},
): SheetMetrics {
  const sheet = measured['sheet'];
  if (!sheet) {
    return {};
  }
  const metrics: SheetMetrics = {};
  const right = sheet.x + sheet.width;
  const bottom = sheet.y + sheet.height;
  const h = measured['head'];
  const headBottom = h ? h.y + h.height : sheet.y;
  if (head) {
    metrics['sheet.background'] = sheet.background;
    if (h) {
      metrics['head.top'] = round(h.y - sheet.y);
      metrics['head.height'] = h.height;
    }
    const title = measured['title'];
    if (title) {
      metrics['title.top'] = round(title.y - sheet.y);
      metrics['title.start'] = round(title.x - sheet.x);
      metrics['title.fontSize'] = title.fontSize;
      metrics['title.fontWeight'] = title.fontWeight;
      metrics['title.color'] = title.color;
    }
    const close = measured['close'];
    if (close) {
      metrics['close.side'] = title && close.x > title.x ? 'end' : 'start';
      metrics['close.size'] = close.width;
      metrics['close.top'] = round(close.y - sheet.y);
      metrics['close.inset'] = round(
        metrics['close.side'] === 'end'
          ? right - close.x - close.width
          : close.x - sheet.x,
      );
    }
  }
  for (const [name, element] of Object.entries(measured)) {
    if (!element || HEAD_PARTS.has(name)) {
      continue;
    }
    metrics[`${name}.start`] = round(element.x - sheet.x);
    metrics[`${name}.end`] = round(right - element.x - element.width);
    if (name === 'foot') {
      metrics[`${name}.bottom`] = round(bottom - element.y - element.height);
    } else {
      metrics[`${name}.top`] = round(element.y - headBottom);
    }
    metrics[`${name}.height`] = element.height;
    // The foot is a band: only where it sits counts.
    if (name === 'foot') {
      continue;
    }
    metrics[`${name}.fontSize`] = element.fontSize;
    metrics[`${name}.fontWeight`] = element.fontWeight;
    metrics[`${name}.color`] = element.color;
  }
  return metrics;
}

const CHANNELS = /^rgba\(([\d.]+), ([\d.]+), ([\d.]+), ([\d.]+)\)$/;

function sameValue(a: number | string, b: number | string, px: number) {
  if (typeof a === 'number' && typeof b === 'number') {
    return Math.abs(a - b) <= px;
  }
  const [ca, cb] = [String(a).match(CHANNELS), String(b).match(CHANNELS)];
  if (ca && cb) {
    return [1, 2, 3, 4].every(
      (i) => Math.abs(Number(ca[i]) - Number(cb[i])) * (i === 4 ? 255 : 1) <= 2,
    );
  }
  return a === b;
}

/**
 * The metrics in which app and frame differ: lengths beyond `px`, other values when not equal,
 * and metrics only one side has. `skip` leaves out metrics by name (e.g. content-dependent
 * offsets of a frame drawn as a page rather than a sheet).
 */
export function diffMetrics(
  app: SheetMetrics,
  frame: SheetMetrics,
  { px = 2, skip = [] as readonly string[] } = {},
): SheetDeviation[] {
  const deviations: SheetDeviation[] = [];
  for (const metric of new Set([...Object.keys(app), ...Object.keys(frame)])) {
    if (skip.some((part) => metric.endsWith(part) || metric === part)) {
      continue;
    }
    const [a, f] = [app[metric], frame[metric]];
    if (a === undefined || f === undefined) {
      if (a !== f) {
        deviations.push({ metric, app: a ?? null, frame: f ?? null });
      }
      continue;
    }
    if (!sameValue(a, f, px)) {
      deviations.push({ metric, app: a, frame: f });
    }
  }
  return deviations;
}

/** Waits until the sheet on top has stopped moving in. */
export async function settledSheet(page: Page): Promise<Locator> {
  const modal = topSheet(page);
  await expect(modal.locator('app-sheet-head h1')).toBeVisible();
  const wrapper = modal.locator('.modal-wrapper');
  let last = '';
  await expect
    .poll(async () => {
      const box = JSON.stringify(await wrapper.boundingBox());
      const still = box === last;
      last = box;
      return still;
    })
    .toBe(true);
  // The picture is taken with animations disabled, which would undo the finished enter
  // animation of the sheet and slide it out: its end state is kept as plain styles.
  await page.evaluate(() => {
    for (const animation of document.getAnimations()) {
      if (animation.playState === 'finished') {
        animation.commitStyles();
        animation.cancel();
      }
    }
  });
  return modal;
}

export interface SheetCheck {
  /** Screen key in frames.json; a key of `null` means the concept draws no frame. */
  readonly frame: string | null;
  /** Content targets in the app and in the frame, by the same names. */
  readonly app: Targets;
  readonly inFrame: Targets;
  /** The frame is a page, not a sheet: measured from `.scr`, offsets from the top skipped. */
  readonly framePage?: boolean;
  /** Metric names left out of the comparison of the content. */
  readonly skip?: readonly string[];
}

const HEAD_FRAME = 'sheet-head';

/** Frames as pages: the screen is the surface, its head the head. */
const FRAME_PAGE: Targets = {
  sheet: '.scr:not([inert])',
  head: '.scr:not([inert]) .bq-head',
};

/**
 * Measures the sheet on top and compares its head with the sheet of the concept and its content
 * with the frame of the mask. Writes measures, pictures and the deviations to the concept folder,
 * and returns the deviations by part.
 */
export async function expectSheetMeasured(
  page: Page,
  testInfo: TestInfo,
  name: string,
  check: SheetCheck,
): Promise<{ head: SheetDeviation[]; content: SheetDeviation[] }> {
  await settledSheet(page);
  const base = `${name}/${testInfo.project.name}`;
  // Measured on the page: a picture of the modal alone scrolls the app and moves the sheet.
  const app = await measure(
    page,
    Object.fromEntries(
      Object.entries({ ...APP_SHEET, ...check.app }).map(([key, selector]) => [
        key,
        selector
          .split(',')
          .map((part) => `${TOP_SHEET} ${part.trim()}`)
          .join(', '),
      ]),
    ),
    conceptFile(`${base}-app`),
  );
  expect(app['title'], 'the app is measured').not.toBeNull();
  const appMetrics = sheetMetrics(app);
  const result = {
    project: testInfo.project.name,
    frame: check.frame,
    app: appMetrics,
    headFrame: {} as SheetMetrics,
    contentFrame: {} as SheetMetrics,
    head: [] as SheetDeviation[],
    content: [] as SheetDeviation[],
  };

  const { framePage: headPage, frame: headFrame } = await openFrame(
    page,
    HEAD_FRAME,
  );
  await settleFrame(headPage);
  const drawnHead = await measure(
    headFrame,
    FRAME_SHEET,
    conceptFile(`${base}-head-frame`),
  );
  await headPage.close();
  result.headFrame = sheetMetrics(drawnHead);
  const headOnly = (metrics: SheetMetrics) =>
    Object.fromEntries(
      Object.entries(metrics).filter(([key]) =>
        /^(sheet|head|title|close)\./.test(key),
      ),
    );
  result.head = diffMetrics(headOnly(appMetrics), headOnly(result.headFrame));

  if (check.frame) {
    const { framePage, frame } = await openFrame(page, check.frame);
    await settleFrame(framePage);
    const drawn = await measure(
      frame,
      { ...(check.framePage ? FRAME_PAGE : FRAME_SHEET), ...check.inFrame },
      conceptFile(`${base}-frame`),
    );
    await framePage.close();
    expect(drawn['sheet'], 'the frame is measured').not.toBeNull();
    result.contentFrame = sheetMetrics(drawn, { head: false });
    const contentOf = (metrics: SheetMetrics) =>
      Object.fromEntries(
        Object.entries(metrics).filter(
          ([key]) => !/^(sheet|head|title|close)\./.test(key),
        ),
      );
    // A frame of another width says nothing about where lines wrap or how far an element reaches.
    const widths = [app['sheet']?.width ?? 0, drawn['sheet']?.width ?? 0];
    const sameWidth = Math.abs(widths[0] - widths[1]) <= 2;
    result.content = diffMetrics(
      contentOf(appMetrics),
      contentOf(result.contentFrame),
      {
        skip: [
          ...(check.framePage ? ['.top', '.bottom'] : []),
          ...(sameWidth ? [] : ['.end', '.height', '.top']),
          ...(check.skip ?? []),
        ],
      },
    );
  }

  const body = `${JSON.stringify(result, null, 2)}\n`;
  writeFileSync(conceptFile(`${base}-deviations.json`), body);
  await testInfo.attach('deviations', {
    body,
    contentType: 'application/json',
  });
  return { head: result.head, content: result.content };
}

/**
 * Some frame pages scale their phones to the width they had when they loaded; `openFrame`
 * widens the page afterwards, so they are scaled again at full size.
 */
async function settleFrame(framePage: Page): Promise<void> {
  await framePage.evaluate(() => {
    dispatchEvent(new Event('resize'));
    for (const phone of document.querySelectorAll<HTMLElement>(
      '.fit > .phone',
    )) {
      phone.style.transform = '';
    }
  });
}
