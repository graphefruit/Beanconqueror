import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { dialogsClosed } from '../support/beans';
import { openAddBrew } from '../support/brew-form';
import {
  choose,
  scrollSettingsBy,
  SETTINGS_TABS,
  settingsHeights,
  showSettingsTab,
  startOnSettings,
  switchOn,
  type SettingsTab,
} from '../support/settings';
import { mainTabName } from '../support/texts';

/** The screens of the settings, for `pnpm e2e:screens` (see playwright.screens.config.ts). */

// The browser has no Bluetooth plugin, nor a file system for automatic backups.
test.use({
  // One pattern: a list of two would be read as a value with options.
  allowedConsoleErrors: [
    /startScanWithOptions|File system operations are only supported on native platforms/,
  ],
});

const shot = (page: Page, name: string) =>
  expect(page).toHaveScreenshot(`${name}.png`);

const FILE_NAMES: Record<SettingsTab, string> = {
  General: 'general',
  'Bluetooth scale': 'scale',
  'Pressure device': 'pressure',
  'Temperature device': 'temperature',
  'Refractometer device': 'refractometer',
};

/** The whole tab, a screen at a time from the top. */
async function shotsWhileScrolling(page: Page, name: string): Promise<void> {
  const { screen, content, top } = await settingsHeights(page);
  await scrollSettingsBy(page, -top);
  const screens = Math.ceil(content / screen);
  for (let index = 0; index < screens; index++) {
    if (index > 0) {
      await scrollSettingsBy(page, screen);
    }
    await shot(page, `${name}-${index + 1}`);
  }
  // Back at the top, the next tab does not start with a scroll of its own.
  await scrollSettingsBy(page, -content);
}

test('settings tabs', async ({ page }) => {
  test.setTimeout(300_000);
  await startOnSettings(page);
  for (const tab of SETTINGS_TABS) {
    await showSettingsTab(page, tab);
    await shotsWhileScrolling(page, FILE_NAMES[tab]);
  }
});

test('settings with their further fields shown', async ({ page }) => {
  test.setTimeout(300_000);
  await startOnSettings(page);
  for (const name of [
    'Milliseconds?',
    'Start brew delay',
    'Save brew automatically',
    'Activate Visualizer',
    'Enable webhook on target weight reached',
    'Activate Text to speech',
    'Activate haptic feedback',
  ]) {
    await switchOn(page.getByRole('checkbox', { name }));
  }
  await choose(page, 'Provider', 'OpenAI');
  await shotsWhileScrolling(page, 'general-expanded');

  await showSettingsTab(page, 'Bluetooth scale');
  await switchOn(
    page.getByRole('checkbox', { name: 'Start timer automatically?' }),
  );
  await switchOn(
    page.getByRole('checkbox', { name: /^Espresso - Automatically stop brew/ }),
  );
  await page.getByRole('button', { name: /^Weight Reset colors/ }).click();
  await shotsWhileScrolling(page, 'scale-expanded');

  await showSettingsTab(page, 'Pressure device');
  await switchOn(
    page.getByRole('checkbox', {
      name: 'Start timer with predefined pressure',
    }),
  );
  await switchOn(
    page.getByRole('checkbox', { name: 'Stop timer with predefined pressure' }),
  );
  await shotsWhileScrolling(page, 'pressure-expanded');

  await showSettingsTab(page, 'Temperature device');
  await switchOn(
    page.getByRole('checkbox', {
      name: 'Start timer with predefined temperature',
    }),
  );
  await shotsWhileScrolling(page, 'temperature-expanded');
});

test('settings dialogs', async ({ page }) => {
  await startOnSettings(page, (settings) => {
    settings.scale_id = 'AA:BB:CC:DD:EE:01';
    settings.scale_type = 'DECENT';
  });

  await page
    .getByRole('button', { name: /^Find and import an automatic backup/ })
    .click();
  await expect(
    page.getByRole('heading', { name: 'No automatic backups found' }),
  ).toBeVisible();
  await shot(page, 'automatic-backups');
  await page.getByRole('button', { name: 'Close' }).click();
  await dialogsClosed(page);

  await page.getByRole('button', { name: /^Date format, / }).press('Enter');
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await shot(page, 'choice');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await dialogsClosed(page);

  await showSettingsTab(page, 'Bluetooth scale');
  await shot(page, 'scale-connected');

  await showSettingsTab(page, 'Pressure device');
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await shot(page, 'bluetooth-off');
  await page.getByRole('button', { name: 'Ok' }).click();
  await expect(
    page.getByRole('button', { name: 'Search devices again' }),
  ).toBeVisible();
  await shot(page, 'bluetooth-search');
  await page.getByRole('button', { name: 'Close' }).click();
  await dialogsClosed(page);

  await page.getByRole('tab', { name: mainTabName('Brews') }).click();
  await openAddBrew(page);
  await page.getByRole('button', { name: 'Brew options' }).click();
  await expect(
    page.getByRole('button', { name: 'Disconnect scale' }),
  ).toBeVisible();
  await shot(page, 'device-menu');
});
