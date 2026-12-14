import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

import { expect, type Locator, type Page } from '@playwright/test';

import type { ElementMeasure, ScreenMeasure } from './compare';

/** Element name → CSS selector; the first visible match is measured. */
export type Targets = Readonly<Record<string, string>>;

/** The folder of the concept frames; they are not part of the repository. */
function framesDir(): string {
  const dir = process.env['CONCEPT_FRAMES'];
  if (!dir) {
    throw new Error('CONCEPT_FRAMES names no folder of concept frames');
  }
  return dir;
}
const INTER = resolve(
  __dirname,
  '../../src/assets/fonts/inter/InterVariable.woff2',
);
const FONT_URL = 'https://fonts.gstatic.com/concept/inter.woff2';

/** The file a measure and its picture are written to, without extension. */
export function conceptFile(name: string): string {
  return `${process.env['CONCEPT_DIR'] ?? 'test-results/concept-out'}/${name}`;
}

/**
 * Measures `targets` inside `scope` (the whole page or a frame) relative to its top left corner,
 * and writes the measure as `<file>.json` and a picture of the scope as `<file>.png`.
 */
export async function measure(
  scope: Page | Locator,
  targets: Targets,
  file: string,
): Promise<ScreenMeasure> {
  const isPage = 'goto' in scope;
  const origin = isPage ? { x: 0, y: 0 } : await scope.boundingBox();
  if (!origin) {
    throw new Error(`${file}: the measured scope is not shown`);
  }
  const result: Record<string, ElementMeasure | null> = {};
  for (const [name, selector] of Object.entries(targets)) {
    const element = scope.locator(selector).locator('visible=true').first();
    result[name] =
      (await element.count()) === 0
        ? null
        : await element.evaluate(readElement, origin);
  }
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.json`, `${JSON.stringify(result, null, 2)}\n`);
  await scope.screenshot({ path: `${file}.png`, animations: 'disabled' });
  return result;
}

/** Runs in the browser: one element's box, spacing, type and colours. */
function readElement(
  element: Element,
  origin: { x: number; y: number },
): ElementMeasure {
  const round = (value: number) => Math.round(value * 10) / 10;
  const box = element.getBoundingClientRect();
  const style = getComputedStyle(element);
  let next = element.nextElementSibling;
  while (next && next.getBoundingClientRect().height === 0) {
    next = next.nextElementSibling;
  }
  // Browsers report colours as rgb() or color(srgb …); one pixel of a canvas gives the same form.
  const context = document
    .createElement('canvas')
    .getContext('2d', { willReadFrequently: true })!;
  const rgba = (colour: string) => {
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = colour;
    context.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
    return `rgba(${r}, ${g}, ${b}, ${round(a / 255)})`;
  };
  let background = 'rgba(0, 0, 0, 0)';
  for (
    let node: Element | null = element;
    node && background === 'rgba(0, 0, 0, 0)';
    node =
      node.parentElement ??
      ((node.getRootNode() as ShadowRoot).host as Element | undefined) ??
      null
  ) {
    background = getComputedStyle(node).backgroundColor;
  }
  return {
    x: round(box.left - origin.x),
    y: round(box.top - origin.y),
    width: round(box.width),
    height: round(box.height),
    paddingTop: parseFloat(style.paddingTop),
    paddingRight: parseFloat(style.paddingRight),
    paddingBottom: parseFloat(style.paddingBottom),
    paddingLeft: parseFloat(style.paddingLeft),
    gapAfter: next
      ? round(next.getBoundingClientRect().top - box.bottom)
      : null,
    fontSize: parseFloat(style.fontSize),
    fontWeight: style.fontWeight,
    color: rgba(style.color),
    background: rgba(background),
  };
}

/** Where a screen's frame is drawn: `frames.json` in `CONCEPT_FRAMES`, outside the repository. */
function frameOf(screen: string): { file: string; anchor: string } {
  const frames = JSON.parse(
    readFileSync(`${framesDir()}/frames.json`, 'utf8'),
  ) as Record<string, { file: string; anchor: string } | undefined>;
  const frame = frames[screen];
  if (!frame) {
    throw new Error(`frames.json names no frame for ${screen}`);
  }
  return frame;
}

/**
 * Opens the concept frame of `screen` (see `frameOf`) in a new
 * page of the test's context, so it has the same viewport and colour scheme as the app, and
 * returns the frame. Frame pages that offer a 320/390 pt or light/dark switch
 * get the viewport's width and the scheme. Requests to other places are cut off, and the web font
 * is the app's own Inter, so app and frame are measured with the same letters.
 */
export function openFrame(
  page: Page,
  screen: string,
): Promise<{ framePage: Page; frame: Locator }> {
  const { file, anchor } = frameOf(screen);
  return openFrameIn(page, file, anchor);
}

/** As `openFrame`, for a frame `anchor` in `file` of `CONCEPT_FRAMES` that frames.json does not name. */
export async function openFrameIn(
  page: Page,
  file: string,
  anchor: string,
): Promise<{ framePage: Page; frame: Locator }> {
  const framePage = await page.context().newPage();
  const woff2 = readFileSync(INTER);
  await framePage.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith('file:')) {
      return route.continue();
    }
    if (url.startsWith('https://fonts.googleapis.com/')) {
      return route.fulfill({
        contentType: 'text/css',
        body: `@font-face{font-family:"Inter";src:url(${FONT_URL}) format("woff2");font-weight:400 700}`,
      });
    }
    if (url === FONT_URL) {
      return route.fulfill({
        contentType: 'font/woff2',
        headers: { 'access-control-allow-origin': '*' },
        body: woff2,
      });
    }
    return route.abort('blockedbyclient');
  });
  await framePage.goto(`file://${framesDir()}/${file}`);

  const width = String(framePage.viewportSize()?.width);
  const dark = await framePage.evaluate(
    () => matchMedia('(prefers-color-scheme: dark)').matches,
  );
  const theme = dark ? 'dark' : 'light';
  for (const control of [
    `button[data-fw="${width}"]`,
    `button[data-th="${theme}"]`,
    `button[data-theme-set="${theme}"]`,
  ]) {
    const button = framePage.locator(control).first();
    if ((await button.count()) > 0) {
      await button.click();
    }
  }
  await framePage.evaluate(() => document.fonts.ready);
  const frame = framePage.locator(anchor).first();
  await expect(frame, `frame ${anchor} in ${file}`).toBeVisible();
  // Room for the whole frame beside the page's margins, and no sticky bar of the page over it.
  await framePage.setViewportSize({
    width: Number(width) + 64,
    height: framePage.viewportSize()!.height,
  });
  await frame.evaluate((shown) => {
    for (const element of document.body.querySelectorAll<HTMLElement>('*')) {
      const position = getComputedStyle(element).position;
      if (
        !element.contains(shown) &&
        !shown.contains(element) &&
        (position === 'sticky' || position === 'fixed')
      ) {
        element.style.visibility = 'hidden';
      }
    }
  });
  return { framePage, frame };
}
