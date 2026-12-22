import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';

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
 * and writes the measure as `<file>.json` and a picture of the scope as `<file>.png`. Of the
 * names in `every` all visible matches are measured, the first under the name itself.
 */
export async function measure(
  scope: Page | Locator,
  targets: Targets,
  file: string,
  textBoxes: readonly string[] = [],
  every: readonly string[] = [],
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
        : await element.evaluate(readElement, {
            origin,
            text: textBoxes.includes(name),
          });
  }
  // Every further match of these as `name#2`, `name#3`…: their start edges count one by one.
  for (const name of every) {
    const all = scope.locator(targets[name]).locator('visible=true');
    const count = Math.min(await all.count(), 12);
    for (let at = 1; at < count; at++) {
      result[`${name}#${at + 1}`] = await all
        .nth(at)
        .evaluate(readElement, { origin, text: false });
    }
  }
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.json`, `${JSON.stringify(result, null, 2)}\n`);
  await scope.screenshot({ path: `${file}.png`, animations: 'disabled' });
  return result;
}

/**
 * Runs in the browser: one element's box, spacing, type and colours. With `text` the box of its
 * text instead, without padding: where one side spaces a title by padding and the other by
 * margin, the text is what the eye sees.
 */
function readElement(
  element: Element,
  { origin, text }: { origin: { x: number; y: number }; text: boolean },
): ElementMeasure {
  const round = (value: number) => Math.round(value * 10) / 10;
  const range = document.createRange();
  range.selectNodeContents(element);
  const box = text
    ? range.getBoundingClientRect()
    : element.getBoundingClientRect();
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
    paddingTop: text ? 0 : parseFloat(style.paddingTop),
    paddingRight: text ? 0 : parseFloat(style.paddingRight),
    paddingBottom: text ? 0 : parseFloat(style.paddingBottom),
    paddingLeft: text ? 0 : parseFloat(style.paddingLeft),
    gapAfter: next
      ? round(next.getBoundingClientRect().top - box.bottom)
      : null,
    fontSize: parseFloat(style.fontSize),
    fontWeight: style.fontWeight,
    color: rgba(style.color),
    background: rgba(background),
  };
}

/**
 * Where a screen's frame is drawn: `frames.json` in `CONCEPT_FRAMES`, outside the repository.
 * A frame with switches of its own names them in `controls` and its default state in `state`.
 */
interface FrameEntry {
  file: string;
  anchor: string;
  controls?: string;
  state?: string;
}

function frameOf(screen: string): FrameEntry {
  const frames = JSON.parse(
    readFileSync(`${framesDir()}/frames.json`, 'utf8'),
  ) as Record<string, FrameEntry | undefined>;
  const frame = frames[screen];
  if (!frame) {
    throw new Error(`frames.json names no frame for ${screen}`);
  }
  return frame;
}

/**
 * The page itself, or beside it a copy that names its charset: a page published as an artifact
 * leaves it out, and WebKit then reads its UTF-8 as Latin-1 and the frames never draw.
 */
function withCharset(path: string): string {
  const html = readFileSync(path, 'utf8');
  if (/<meta charset/i.test(html.slice(0, 1024))) {
    return path;
  }
  const copy = `${dirname(path)}/.${basename(path, '.html')}.utf8.html`;
  // Written whole and then renamed, so a parallel worker never reads half of it.
  writeFileSync(`${copy}.${process.pid}`, `<meta charset="utf-8">\n${html}`);
  renameSync(`${copy}.${process.pid}`, copy);
  return copy;
}

/**
 * Opens the concept frame of `screen` (see `frameOf`) in a new
 * page of the test's context, so it has the same viewport and colour scheme as the app, and
 * returns the frame. Frame pages that offer a 320/390 pt or light/dark switch
 * get the viewport's width and the scheme. Requests to other places are cut off, and the web font
 * is the app's own Inter, so app and frame are measured with the same letters.
 * A frame with switches of its own gets the width (the tablet width above 900), the text size
 * and the state (`options.state`, else the one of `frames.json`).
 */
export function openFrame(
  page: Page,
  screen: string,
  options: { state?: string; textScale?: number } = {},
): Promise<{ framePage: Page; frame: Locator }> {
  const { file, anchor, controls, state } = frameOf(screen);
  return openFrameIn(page, file, anchor, {
    controls,
    state: options.state ?? state,
    textScale: options.textScale,
  });
}

/**
 * As `openFrame`, for a frame `anchor` in `file` of `CONCEPT_FRAMES` that frames.json does not name;
 * `switches` are the frame's own controls and the state and text size to set on them.
 */
export async function openFrameIn(
  page: Page,
  file: string,
  anchor: string,
  switches: { controls?: string; state?: string; textScale?: number } = {},
): Promise<{ framePage: Page; frame: Locator }> {
  const { controls, state, textScale } = switches;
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
  await framePage.goto(`file://${withCharset(`${framesDir()}/${file}`)}`);

  // The frames draw their own text size (switch "Schrift"); the 200 % of the
  // project, which the context sets on every page, would scale the page around them.
  await framePage.evaluate(() => {
    document.documentElement.style.fontSize = '';
  });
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
  if (controls) {
    const set = {
      w: Number(width) > 900 ? '1180' : width,
      tf: String(textScale ?? 1),
      sc: state,
    };
    for (const [key, value] of Object.entries(set)) {
      const button = framePage.locator(
        `${controls} button[data-k="${key}"][data-v="${value}"]`,
      );
      // Clicked in the page: at 200 % text the switches may lie under other ones.
      if (value && (await button.count()) > 0) {
        await button.evaluate((control) => (control as HTMLElement).click());
      }
    }
  }
  await framePage.evaluate(() => document.fonts.ready);
  const frame = framePage.locator(anchor).first();
  await expect(frame, `frame ${anchor} in ${file}`).toBeVisible();
  // Room for the whole frame beside the page's margins, and no sticky bar of the page over it.
  // A tablet frame is drawn wider than the tablet of the test.
  const drawn = controls ? ((await frame.boundingBox())?.width ?? 0) : 0;
  await framePage.setViewportSize({
    width: Math.max(Number(width), Math.ceil(drawn)) + 64,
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
