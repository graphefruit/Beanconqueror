import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import type { Locator, Page, TestInfo } from '@playwright/test';

import { expect } from '../fixtures';
import { waitForAnimations } from '../support/layout';
import { compare, type ScreenMeasure } from './compare';
import { conceptFile, measure, openFrame, type Targets } from './measure';

/**
 * A form page of the app (bean, green bean, roast) beside its frame in the concept: both are
 * measured from the top of the page below the status bar, and every difference is written to
 * `<name>-deviations.json`.
 */
export interface FormCheck {
  /** Folder and file name of the measures, e.g. `bean/neu`. */
  name: string;
  /** The screen in `frames.json`. */
  screen: string;
  /** The state of the frame, where the screen has several. */
  state?: string;
  /** The page of the app, from its head to its last card. */
  app: Locator;
  appTargets: Targets;
  frameTargets: Targets;
  /** What is done in the frame before it is measured, e.g. a tap that opens a part. */
  onFrame?: (frame: Locator) => Promise<void>;
  /** A sheet or a message over the page: pictures of the whole screen of both sides. */
  overlay?: boolean;
}

/**
 * The differences a state may show, each named with its reason, per screen of the projects
 * (`allowed.json`): `state → "element.property" → { reason, projects? }`, all projects where
 * none are named. Any other difference fails the check.
 */
type Allowed = Record<
  string,
  Record<string, { reason: string; projects?: string[] }>
>;
const ALLOWED = JSON.parse(
  readFileSync(resolve(__dirname, 'allowed.json'), 'utf8'),
) as Allowed;

/** Elements whose start edge counts: values, the share column and the stars. */
const STARTS = new Set([
  'numberValue',
  'textValue',
  'readonlyValue',
  'originShare',
  'stars',
  'timeCell',
]);

/** Of these all matches are measured: the share column and the time cells, row by row. */
const EVERY = ['originShare', 'timeCell'];

/** Titles spaced by padding on one side and by margin on the other: their text is measured. */
const TEXT_BOXES = ['groupTitle'];

/** The properties a difference in counts. */
const COUNTED = new Set([
  'present',
  'height',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'fontSize',
  'fontWeight',
  'color',
  'background',
]);

/**
 * Waits until a form page with the title `title` has opened. Not by a trial click on "Save":
 * at 200 % text the pill does not hold still for it.
 */
export async function formOpened(page: Page, title: RegExp): Promise<void> {
  await expect(
    page.getByRole('heading', { level: 1, name: title }).last(),
  ).toBeVisible();
  await waitForAnimations(page);
}

/** Waits until the app follows the colour scheme of the project. */
export async function schemeApplied(
  page: Page,
  testInfo: TestInfo,
): Promise<void> {
  const dark = testInfo.project.use.colorScheme === 'dark';
  await expect(page.locator('html')).toHaveClass(
    dark ? /ion-palette-dark/ : /^(?!.*ion-palette-dark)/,
  );
}

export async function checkForm(
  page: Page,
  testInfo: TestInfo,
  check: FormCheck,
): Promise<void> {
  if (!check.overlay) {
    await waitForAnimations(page);
  }
  const file = `${check.name}/${testInfo.project.name}`;
  const app = await measure(
    check.app,
    check.appTargets,
    conceptFile(`${file}-app`),
    TEXT_BOXES,
    EVERY.filter((name) => name in check.appTargets),
  );
  expect(app['title'], 'the app is measured').not.toBeNull();
  if (!check.overlay) {
    await wholePage(page, check.app, conceptFile(`${file}-app-full.png`));
  }

  const { textSize } = testInfo.project.use as { textSize?: string };
  if (!check.overlay) {
    await expectNoDotAtLineStart(check.app);
  }
  const textScale = textSize === '200%' ? 2 : 1;
  const { framePage, frame } = await openFrame(page, check.screen, {
    state: check.state,
    textScale,
  });
  // The app shows a scale button only with a connected scale (decided); the browser has
  // none, so the frame is measured without its scale buttons too. The green bean row of the
  // frame keeps a grid column for its button; without the button that column and its 12 pt
  // gap go as well, else the value would end 12 pt before the edge.
  await frame.evaluate((main) => {
    for (const button of main.querySelectorAll<HTMLElement>(
      'button.side[data-a="scale"]',
    )) {
      button.style.display = 'none';
      const row = button.parentElement!;
      if (getComputedStyle(row).display === 'grid') {
        row.style.gridTemplateColumns = 'minmax(0, 1fr) auto';
      }
    }
  });
  if (check.onFrame) {
    await check.onFrame(frame);
    await framePage.evaluate(() => document.fonts.ready);
  }
  if (check.overlay) {
    await page.screenshot({ path: conceptFile(`${file}-app-screen.png`) });
    await frame
      .locator('xpath=ancestor-or-self::*[contains(@class,"ph")][1]')
      .screenshot({ path: conceptFile(`${file}-frame-screen.png`) });
  }
  const drawn = await measure(
    frame,
    check.frameTargets,
    conceptFile(`${file}-frame`),
    TEXT_BOXES,
    EVERY.filter((name) => name in check.frameTargets),
  );
  // The whole frame, also what its page scrolls to.
  await frame.evaluate((main) => {
    const phone = main.closest<HTMLElement>('.ph')!;
    phone.style.height = 'auto';
    for (const list of phone.querySelectorAll<HTMLElement>('.lv')) {
      list.style.overflow = 'visible';
    }
  });
  // A viewport as tall as the frame, so the picture starts at its top.
  const height = (await frame.boundingBox())?.height ?? 0;
  await framePage.setViewportSize({
    width: framePage.viewportSize()!.width,
    height: Math.ceil(height) + 200,
  });
  await frame.scrollIntoViewIfNeeded();
  await frame.screenshot({ path: conceptFile(`${file}-frame-full.png`) });
  await framePage.close();
  expect(drawn['title'], 'the frame is measured').not.toBeNull();

  const deviations = compare(fromCardEdge(app), fromCardEdge(drawn));
  const body = `${JSON.stringify(deviations, null, 2)}\n`;
  writeFileSync(conceptFile(`${file}-deviations.json`), body);
  await testInfo.attach(`deviations-${check.name}`, {
    body,
    contentType: 'application/json',
  });
  const counted = deviations.filter(
    (one) =>
      COUNTED.has(one.property) ||
      (one.property === 'x' && STARTS.has(one.element.split('#')[0])),
  );
  const project = testInfo.project.name;
  const allowed = ALLOWED[check.name] ?? {};
  writeFileSync(
    conceptFile(`${file}-pairs.json`),
    `${JSON.stringify(counted.map((one) => `${one.element}.${one.property}`))}\n`,
  );
  const unexpected = counted.filter((one) => {
    const entry = allowed[`${one.element}.${one.property}`];
    return !entry || (entry.projects && !entry.projects.includes(project));
  });
  // CONCEPT_RECORD only writes the pairs, to name them in allowed.json. Over a sheet or a
  // message the pictures are compared, not the page below.
  if (!process.env['CONCEPT_RECORD'] && !check.overlay) {
    expect(unexpected, `differences of ${check.name} not allowed`).toEqual([]);
  }
}

/** A picture of the whole page of the app: a viewport as tall as its content, then back. */
async function wholePage(
  page: Page,
  app: Locator,
  path: string,
): Promise<void> {
  const viewport = page.viewportSize()!;
  const height = await app
    .locator('ion-content')
    .first()
    .evaluate(async (content) => {
      const scroll = await (
        content as HTMLElement & { getScrollElement(): Promise<HTMLElement> }
      ).getScrollElement();
      return scroll.scrollHeight - scroll.clientHeight;
    });
  await page.setViewportSize({ ...viewport, height: viewport.height + height });
  await waitForAnimations(page);
  await app.screenshot({ path, animations: 'disabled' });
  await page.setViewportSize(viewport);
  await waitForAnimations(page);
}

/**
 * Start edges from the edge of the first card: the app shows a form on a tablet in a column
 * of its dialog, the frame beside its list, so the page edges differ while the cards match.
 */
function fromCardEdge(measured: ScreenMeasure): ScreenMeasure {
  const edge = measured['card']?.x ?? 0;
  return Object.fromEntries(
    Object.entries(measured).map(([name, one]) => [
      name,
      one && { ...one, x: Math.round((one.x - edge) * 10) / 10 },
    ]),
  );
}

/**
 * No rendered line of the page starts or ends with a dot ("·"): every visible dot has a visible
 * character before and after it on its own line, within the same block. Characters clipped by
 * a box (the leading dot of a line of pieces) or hidden from view do not count.
 */
async function expectNoDotAtLineStart(app: Locator): Promise<void> {
  const wrong = await app.evaluate((root) => {
    const shown = (rect: DOMRect, from: Element): boolean => {
      if (rect.width <= 1 || rect.height <= 1) {
        return false;
      }
      for (
        let box: Element | null = from;
        box && box !== root.parentElement;
        box = box.parentElement
      ) {
        const style = getComputedStyle(box);
        if (
          style.visibility === 'hidden' ||
          style.clipPath.startsWith('inset(50%')
        ) {
          return false;
        }
        if (style.overflowX !== 'visible' || style.overflowY !== 'visible') {
          const edge = box.getBoundingClientRect();
          if (rect.right <= edge.left + 0.5 || rect.left >= edge.right - 0.5) {
            return false;
          }
        }
      }
      return true;
    };
    const blockOf = (element: Element): Element => {
      let at: Element = element;
      while (at !== root && getComputedStyle(at).display.startsWith('inline')) {
        at = at.parentElement!;
      }
      return at;
    };
    const chars: { ch: string; rect: DOMRect; block: Element }[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement!;
      const text = node.nodeValue ?? '';
      for (let at = 0; at < text.length; at++) {
        if (/\s/.test(text[at])) {
          continue;
        }
        range.setStart(node, at);
        range.setEnd(node, at + 1);
        const rect = range.getClientRects()[0];
        if (rect && shown(rect, parent)) {
          chars.push({ ch: text[at], rect, block: blockOf(parent) });
        }
      }
    }
    const sameLine = (a: DOMRect, b: DOMRect) =>
      Math.abs(a.top + a.height / 2 - (b.top + b.height / 2)) <
      Math.min(a.height, b.height) / 2;
    return chars.flatMap(({ ch, rect, block }, at) => {
      if (ch !== '·') {
        return [];
      }
      const before = chars[at - 1];
      const after = chars[at + 1];
      const starts =
        !before || before.block !== block || !sameLine(before.rect, rect);
      const ends =
        !after || after.block !== block || !sameLine(after.rect, rect);
      if (!starts && !ends) {
        return [];
      }
      const near = chars
        .slice(Math.max(0, at - 12), at + 12)
        .map((one) => one.ch)
        .join('');
      return [`${starts ? 'starts' : 'ends'} a line: …${near}…`];
    });
  });
  expect(wrong, 'a dot starts or ends a rendered line').toEqual([]);
}

/** Clicks in the frame by the page: at 200 % its switches may lie over the parts. */
export async function tapInFrame(
  frame: Locator,
  selector: string,
): Promise<void> {
  await frame
    .locator(selector)
    .first()
    .evaluate((element) => (element as HTMLElement).click());
}

/**
 * Pictures of the screen of the app and of the frame, for what only shows for a moment or over
 * the page (a message after saving): `<name>/<project>-{app,frame}-screen.png`.
 */
export async function pictures(
  page: Page,
  testInfo: TestInfo,
  check: Pick<FormCheck, 'name' | 'screen' | 'state' | 'onFrame'>,
): Promise<void> {
  const file = `${check.name}/${testInfo.project.name}`;
  await page.screenshot({ path: conceptFile(`${file}-app-screen.png`) });
  const { textSize } = testInfo.project.use as { textSize?: string };
  const { framePage, frame } = await openFrame(page, check.screen, {
    state: check.state,
    textScale: textSize === '200%' ? 2 : 1,
  });
  await check.onFrame?.(frame);
  await frame
    .locator('xpath=ancestor-or-self::*[contains(@class,"ph")][1]')
    .screenshot({ path: conceptFile(`${file}-frame-screen.png`) });
  await framePage.close();
}

/** What both form pages share: head, group titles, cards and the cells of the grid. */
export const FORM_APP: Targets = {
  title: 'ion-header [role="heading"]',
  close: 'ion-header ion-button',
  save: 'app-save-line button',
  card: 'ion-content .bq-card',
  cell: 'app-cell:not(.readonly)',
  cellLabel: 'app-cell:not(.readonly) .label',
  numberValue: 'app-cell input.value[inputmode="decimal"]',
  // Words: a note, a line of text, a field with suggestions.
  textValue: 'app-cell textarea.value, app-cell input.value:not([inputmode])',
  readonlyCell: 'app-cell.readonly',
  readonlyValue: 'app-cell.readonly .value',
  segment: 'app-segment [role="radiogroup"]',
  segmentChecked: 'app-segment [role="radio"][aria-checked="true"]',
  swatches: 'app-roast-swatches',
  swatch: 'app-roast-swatches [role="radio"]',
  moreRow: 'app-more-row button',
};

export const FORM_FRAME: Targets = {
  title: '.fh h1, h1.bigt',
  close: '.fh .x',
  save: '.fh .save',
  card: 'section.card',
  cell: 'label.cell',
  cellLabel: 'label.cell .cl',
  numberValue: '.cell input.val',
  textValue: '.cell textarea.tin',
  readonlyCell: '.cell.ro',
  readonlyValue: '.cell.ro .ro',
  segment: '.seg',
  segmentChecked: '.seg [role="radio"][aria-checked="true"]',
  swatches: '.swrow',
  swatch: '.sw [role="radio"]',
  moreRow: 'button.more',
};
