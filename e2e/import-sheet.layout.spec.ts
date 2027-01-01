import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { createBackupZip } from './support/backup-file';
import { firstBrewData, seedFirstBrew } from './support/first-brew';
import { importSheet } from './support/import-sheet';
import { overlapping } from './support/layout-rules';
import type { Box } from './support/layout-rules';

/**
 * Before an import replaces all data, a table compares the device with the
 * file. On narrow phones and at 200 % text it must stay readable, above all
 * the two dates that tell which data is newer (layout projects in
 * playwright.config.ts).
 */

const NOW = new Date('2026-12-20T10:30:00+01:00');
const DEVICE_DAY = new Date('2026-12-03T12:04:00+01:00');
const FILE_DAY = new Date('2026-11-28T09:30:00+01:00');

/** Opens the comparison for a backup of `FILE_DAY`; found without texts, which differ per language. */
async function openComparison(page: Page, language: string): Promise<void> {
  await page.clock.setFixedTime(NOW);
  await seedFirstBrew(page, DEVICE_DAY, (data) => {
    data.SETTINGS[0].language = language;
  });
  await page.goto('/');
  /* eslint-disable playwright/no-raw-locators -- the way there by places, not by texts */
  await page.locator('ion-tab-button[tab=profile]').click();
  await page
    .locator('app-profile ion-item', {
      has: page.locator('ion-icon[name="save-outline"]'),
    })
    .click();
  const fileChooser = page.waitForEvent('filechooser');
  await page.locator('ion-item[id="data.import"]').click();
  /* eslint-enable playwright/no-raw-locators */
  await (
    await fileChooser
  ).setFiles({
    name: 'Beanconqueror.zip',
    mimeType: 'application/zip',
    buffer: createBackupZip(firstBrewData(FILE_DAY)),
  });
  await expect(importSheet(page).getByRole('table')).toBeVisible();
}

interface TableWords {
  words: Box[];
  /** Broken inside, over two lines. */
  broken: string[];
  /** Wider than their cell, so they reach into the next one or off the screen. */
  cut: string[];
}

async function tableWords(page: Page): Promise<TableWords> {
  return importSheet(page)
    .getByRole('table')
    .evaluate((table) => {
      const words: Box[] = [];
      const broken: string[] = [];
      const cut: string[] = [];
      const texts = document.createTreeWalker(table, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      while (texts.nextNode()) {
        const text = texts.currentNode as Text;
        const cell = text.parentElement!.closest('th, td')!;
        const edges = cell.getBoundingClientRect();
        for (const { 0: word, index } of text.data.matchAll(/\S+/g)) {
          range.setStart(text, index);
          range.setEnd(text, index + word.length);
          const boxes = [...range.getClientRects()];
          if (boxes.length > 1) {
            broken.push(word);
          }
          for (const { left, right, top, bottom } of boxes) {
            words.push({ name: word, left, right, top, bottom });
            if (left < edges.left - 0.5 || right > edges.right + 0.5) {
              cut.push(word);
            }
          }
        }
      }
      return { words, broken, cut };
    });
}

test('the comparison before an import shows every value whole and apart', async ({
  page,
  appLanguage,
}) => {
  await openComparison(page, appLanguage);

  for (const width of [320, 390]) {
    for (const textSize of ['100%', '200%']) {
      await test.step(`${width} px wide, ${textSize} text`, async () => {
        await page.setViewportSize({ width, height: 700 });
        await page.evaluate((size) => {
          document.documentElement.style.fontSize = size;
        }, textSize);

        const { words, broken, cut } = await tableWords(page);
        expect(words.map(({ name }) => name)).toEqual(
          expect.arrayContaining(['03.12.2026', '28.11.2026']),
        );
        expect.soft(broken, 'broken inside').toEqual([]);
        expect.soft(cut, 'out of their cell').toEqual([]);
        // A pixel wider on each side, so words that only touch count as well.
        const wider = words.map((word) => ({
          ...word,
          left: word.left - 1,
          right: word.right + 1,
        }));
        expect.soft(overlapping(wider), 'no space between').toEqual([]);
      });
    }
  }
});
