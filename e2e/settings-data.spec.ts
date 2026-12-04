import { readFile } from 'node:fs/promises';

import type { Download, Page } from '@playwright/test';
import {
  configure,
  TextWriter,
  Uint8ArrayReader,
  ZipReader,
} from '@zip.js/zip.js';

import { expect, test } from './fixtures';
import { doubleTextSize, expectNoAxeViolations } from './support/axe';
import { dialogsClosed } from './support/beans';
import { measureLayout } from './support/layout';
import { profileHub, showProfileHub } from './support/profile';
import {
  holdSlidersLocked,
  openSettings,
  settingsPage,
  startOnSettings,
  storedSettings,
} from './support/settings';
import { readStoredValue } from './support/stored-values';

/**
 * The group Data & backup in the browser: its state, then the export downloads
 * the backup file, the Excel export a table, and the search for automatic
 * backups finds none, as the browser has no file system. Importing a backup is
 * in import-backup.spec.ts.
 */

async function downloaded(
  page: Page,
  click: () => Promise<void>,
): Promise<Download> {
  const download = page.waitForEvent('download');
  await click();
  return download;
}

/** The stored values in the backup's main file. */
async function backupContent(
  download: Download,
): Promise<Record<string, unknown[]>> {
  configure({ useWebWorkers: false });
  const zip = new ZipReader(
    new Uint8ArrayReader(new Uint8Array(await readFile(await download.path()))),
  );
  const entries = await zip.getEntries();
  const main = entries.find((entry) => entry.filename === 'Beanconqueror.json');
  if (!main || main.directory) {
    throw new Error(
      `No Beanconqueror.json in ${entries.map((e) => e.filename).join(', ')}`,
    );
  }
  const text = await main.getData(new TextWriter());
  await zip.close();
  return JSON.parse(text) as Record<string, unknown[]>;
}

test('the group Data & backup says how old the backup is and stays readable in light, dark and at 200 % text', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await startOnSettings(page);
  await showProfileHub(page);
  // The browser keeps no automatic backup.
  await expect(
    profileHub(page).getByRole('button', { name: /^Data & backup/ }),
  ).toHaveAccessibleName(/No automatic backup yet/);

  await openSettings(page, 'Data & backup');
  const group = settingsPage(page);
  await expect(group.getByRole('heading', { level: 2 })).toHaveText([
    'Status',
    'Restore',
    'Excel',
    'On this device',
  ]);
  await expect(
    group.getByText('There is no automatic backup on this device yet.'),
  ).toBeVisible();
  // The export is the one main action, first after the status.
  await expect(
    group.getByRole('button', { name: /^Export now \(ZIP\)/ }),
  ).toBeVisible();
  await expect(
    group.getByRole('button', { name: /^Import from file/ }),
  ).toHaveAccessibleName(/Replaces all data on this device/);
  await expectNoAxeViolations(page);
  // Also while scrolling, when the image quality slider is locked against a swipe.
  await holdSlidersLocked(page);
  await expectNoAxeViolations(page);

  await doubleTextSize(page);
  expect((await measureLayout(page)).overflowing).toEqual([]);
});

test('the export downloads the data without the passwords, which stay in the app', async ({
  page,
}) => {
  await startOnSettings(
    page,
    (settings) => {
      settings.visualizer_password = 'secret';
      settings.cloud_ai_api_key = 'sk-test';
    },
    'Data & backup',
  );

  const download = await downloaded(page, () =>
    page.getByRole('button', { name: /^Export now/ }).click(),
  );
  expect(download.suggestedFilename()).toBe('Beanconqueror.zip');

  const backup = await backupContent(download);
  for (const key of ['BEANS', 'BREWS', 'MILL', 'PREPARATION']) {
    expect(backup[key], key).toEqual(await readStoredValue(page, key));
  }
  const [settings] = backup.SETTINGS as Record<string, unknown>[];
  expect(settings.visualizer_password).toBe('');
  expect(settings.cloud_ai_api_key).toBe('');
  const kept = await storedSettings(page);
  expect([kept.visualizer_password, kept.cloud_ai_api_key]).toEqual([
    'secret',
    'sk-test',
  ]);
});

test('the Excel export downloads a table named with the date and time', async ({
  page,
}) => {
  await startOnSettings(page, undefined, 'Data & backup');
  const download = await downloaded(page, () =>
    page.getByRole('button', { name: 'Excel export' }).click(),
  );
  expect(download.suggestedFilename()).toMatch(
    /^Beanconqueror_export_01_03_2026_\d\d_\d\d_\d\d\.xlsx$/,
  );
  const table = await readFile(await download.path());
  // An xlsx file is a ZIP.
  expect(table.subarray(0, 2).toString('latin1')).toBe('PK');
});

test.describe('the search for automatic backups in the browser', () => {
  // The browser has no file system; the list logs that and stays empty.
  test.use({
    allowedConsoleErrors: [
      /File system operations are only supported on native platforms/,
    ],
  });

  test('finds none and offers nothing to import', async ({ page }) => {
    await startOnSettings(page, undefined, 'Data & backup');
    await page
      .getByRole('button', { name: /^Restore automatic backup/ })
      .click();

    const dialog = page.getByRole('dialog', {
      name: 'Import automatic backup file',
    });
    await expect(dialog).toBeVisible();
    // Only the dialog on top is in the accessibility tree, so its controls are found on the page.
    await expect(
      page.getByRole('heading', { name: 'No automatic backups found' }),
    ).toBeVisible();
    await expect(page.getByRole('radio')).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Import', exact: true }),
    ).toBeDisabled();

    await page.getByRole('button', { name: 'Close' }).click();
    await dialogsClosed(page);
    expect(await readStoredValue(page, 'LAST_RESTORE')).toBeNull();
  });
});

test('the Excel import of roasted beans asks for a file', async ({ page }) => {
  await startOnSettings(page, undefined, 'Data & backup');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Import roasted beans' }).click();
  expect((await chooser).isMultiple()).toBe(false);
});

test('the Excel import of green beans asks for a file', async ({ page }) => {
  await startOnSettings(
    page,
    (settings) => {
      settings.show_roasting_section = true;
    },
    'Data & backup',
  );
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Import green beans' }).click();
  expect((await chooser).isMultiple()).toBe(false);
});

test('the import templates open on the documentation site', async ({
  page,
  context,
}) => {
  await context.route('https://beanconqueror.gitbook.io/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>files</title>' }),
  );
  await startOnSettings(page, undefined, 'Data & backup');
  const opened = context.waitForEvent('page');
  await page.getByRole('button', { name: 'Download import templates' }).click();
  expect((await opened).url()).toBe(
    'https://beanconqueror.gitbook.io/beanconqueror/resources/files',
  );
});
