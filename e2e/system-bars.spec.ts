import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { startWithSkippedFirstRun } from './support/first-run';
import { openFromProfile } from './support/profile';
import { settingsRows } from './support/settings';

/**
 * Browsers colour their toolbar from <meta name="theme-color">; native builds
 * paint the status bar with the same token. Both go on from the dark head of the
 * page in the active mode, also when the app setting differs from the system.
 */
async function openSettings(page: Page): Promise<void> {
  await openFromProfile(page, 'Appearance & accessibility');
}

/** Presses the pill of a mode in the group "Theme mode". */
async function chooseTheme(page: Page, mode: string): Promise<void> {
  const pill = page
    .getByRole('group', { name: 'Theme mode' })
    .getByRole('button', { name: mode, exact: true });
  await pill.click();
  await expect(pill).toHaveAttribute('aria-pressed', 'true');
}

/** Every theme-color tag, so a stale media variant cannot hide behind the first one. */
async function themeColors(page: Page): Promise<string[]> {
  return page
    .locator('meta[name="theme-color"]')
    .evaluateAll((metas) =>
      metas.map((meta) => (meta as HTMLMetaElement).content),
    );
}

const HEADER_ON_SHOW = '.ion-page:not(.ion-page-hidden) > ion-header';

/** The colour of the head of the page on show as the browser renders it, as #rrggbb. */
async function headColour(page: Page): Promise<string> {
  return page
    .locator(HEADER_ON_SHOW)
    .filter({ visible: true })
    .last()
    .evaluate((header) => {
      const [r, g, b] = getComputedStyle(header)
        .backgroundColor.match(/\d+/g)!
        .slice(0, 3)
        .map(Number);
      return (
        '#' + [r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')
      );
    });
}

/** Every distinct background of the settings rows (Ionic paints it inside the item), as rgb(). */
async function settingsRowBackgrounds(page: Page): Promise<string[]> {
  return settingsRows(page).evaluateAll((items) => [
    ...new Set(
      items.map(
        (item) =>
          getComputedStyle(item.shadowRoot!.querySelector('.item-native')!)
            .backgroundColor,
      ),
    ),
  ]);
}

async function expectBarMatchesHead(page: Page, colour: string): Promise<void> {
  await expect.poll(() => themeColors(page)).toEqual([colour, colour]);
  expect(await headColour(page)).toBe(colour);
}

const LIGHT_HEAD = '#211914';
const DARK_HEAD = '#0b0807';
// The card surface the settings rows sit on.
const WHITE_ROW = 'rgb(255, 255, 255)';
const DARK_ROW = 'rgb(42, 33, 26)';

test('theme-color follows the head of the chosen mode', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await startWithSkippedFirstRun(page);
  await expectBarMatchesHead(page, LIGHT_HEAD);

  await openSettings(page);
  await expect.poll(() => settingsRowBackgrounds(page)).toEqual([WHITE_ROW]);
  await chooseTheme(page, 'Dark');
  await expect(page.locator('html')).toHaveClass(/ion-palette-dark/);
  await expectBarMatchesHead(page, DARK_HEAD);
  // The open settings page takes the new colours at once, not after a restart.
  await expect.poll(() => settingsRowBackgrounds(page)).toEqual([DARK_ROW]);

  await chooseTheme(page, 'Light');
  await expect(page.locator('html')).not.toHaveClass(/ion-palette-dark/);
  await expectBarMatchesHead(page, LIGHT_HEAD);
  await expect.poll(() => settingsRowBackgrounds(page)).toEqual([WHITE_ROW]);
});

test('theme-color follows the system scheme live in system mode', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await startWithSkippedFirstRun(page);
  await openSettings(page);
  await chooseTheme(page, 'System');
  await expectBarMatchesHead(page, LIGHT_HEAD);

  await page.emulateMedia({ colorScheme: 'dark' });
  await expectBarMatchesHead(page, DARK_HEAD);
  await expect.poll(() => settingsRowBackgrounds(page)).toEqual([DARK_ROW]);

  await page.emulateMedia({ colorScheme: 'light' });
  await expectBarMatchesHead(page, LIGHT_HEAD);
  await expect.poll(() => settingsRowBackgrounds(page)).toEqual([WHITE_ROW]);
});
