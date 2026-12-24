import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { startWithSkippedFirstRun } from './support/first-run';
import { openFromProfile } from './support/profile';
import { chooseLanguage } from './support/settings';

/**
 * Fonts Chromium actually rendered a piece of visible text with (DevTools
 * "Rendered fonts"); computed styles only list the requested families.
 */
async function renderedFontsOfText(page: Page, text: string) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  await cdp.send('DOM.getDocument');
  const { result } = await cdp.send('Runtime.evaluate', {
    expression: `(() => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const element = node.parentElement;
        if (node.data.trim() === ${JSON.stringify(text)} && element.checkVisibility()) {
          return element;
        }
      }
      return null;
    })()`,
  });
  expect(result.objectId, `visible text "${text}"`).toBeTruthy();
  const { nodeId } = await cdp.send('DOM.requestNode', {
    objectId: result.objectId!,
  });
  const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
  await cdp.detach();
  return fonts;
}

async function openSettings(page: Page): Promise<void> {
  await openFromProfile(page, 'General');
}

test('English text is set in the bundled Inter font', async ({ page }) => {
  await startWithSkippedFirstRun(page);

  const inter = await page.evaluate(async () => {
    await document.fonts.ready;
    const faces = [...document.fonts].filter(
      (face) => face.family.replace(/"/g, '') === 'Inter',
    );
    return {
      check: document.fonts.check('16px Inter'),
      loaded: faces.some((face) => face.status === 'loaded'),
      bodyFamily: getComputedStyle(document.body).fontFamily,
    };
  });
  expect(inter.loaded, 'Inter font face loaded').toBe(true);
  expect(inter.check).toBe(true);
  expect(inter.bodyFamily).toMatch(/^"?Inter"?,/);

  await expect(page.getByRole('tab', { name: 'Home' })).toBeVisible();
  const fonts = await renderedFontsOfText(page, 'Home');
  expect(fonts).toContainEqual(
    expect.objectContaining({
      familyName: expect.stringMatching(/^Inter/),
      isCustomFont: true,
    }),
  );
});

test('a value is set in the digits font, all beside its digits in a text font', async ({
  page,
}) => {
  await startWithSkippedFirstRun(page);
  await page.evaluate(async () => {
    document.body.insertAdjacentHTML(
      'beforeend',
      '<p class="bq-figure"><span>36.4</span><small>g</small></p><p class="bq-figure">٣٦٫٤</p>',
    );
    await document.fonts.load('600 1rem "BQ Digits"', '36.4');
    await document.fonts.ready;
  });

  for (const [text, family] of [
    ['36.4', /^Barlow Semi Condensed/],
    ['g', /^Inter/],
    ['٣٦٫٤', /^Noto Sans Arabic/],
  ] as const) {
    expect(await renderedFontsOfText(page, text), text).toEqual([
      expect.objectContaining({
        familyName: expect.stringMatching(family),
        isCustomFont: true,
      }),
    ]);
  }
});

test('Japanese puts a Japanese system font first', async ({ page }) => {
  await startWithSkippedFirstRun(page);
  await openSettings(page);
  await chooseLanguage(page, 'Japanese');

  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  const family = await page.evaluate(
    () => getComputedStyle(document.body).fontFamily,
  );
  expect(family).toMatch(/^"?(Hiragino Sans|Hiragino Kaku Gothic ProN)"?,/);
  expect(family).toContain('Inter');
});
