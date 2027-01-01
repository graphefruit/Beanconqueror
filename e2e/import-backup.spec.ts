import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { expectNoAxeViolations } from './support/axe';
import { createBackupZip } from './support/backup-file';
import { inBlackAndWhite } from './support/black-and-white';
import { startWithFirstBrew } from './support/first-brew';
import { importSheet } from './support/import-sheet';
import { cardSubline, listCard } from './support/list-cards';
import { openAutomaticBackups } from './support/overlays';
import { openFromProfile } from './support/profile';
import { openSettings, settingSwitch } from './support/settings';
import { readStoredValue } from './support/stored-values';

/**
 * An import replaces all data. A sheet compares the device and the file and
 * says what happens to the current data. In the app that data is saved into a
 * backup file first; the browser has no file system, so no file is written
 * there and the import still runs.
 */

interface StoredEntry {
  name?: string;
  config: Record<string, unknown>;
}

interface StoredRestoreNote {
  last_restore_at: number;
  source: string;
  record_count: number;
  file_name?: string;
}

const IMPORTED_BEAN_NAME = 'Kenya Gatomboya AA';

/** Collections of entries that the first run filled. */
const ENTRY_COLLECTIONS = ['BEANS', 'PREPARATION', 'MILL', 'BREWS'];

/**
 * A backup of the data the first run stored, with the bean renamed, and the
 * number of entries in it. The settings hold no analytics choice, so the app
 * asks for it after the import, as for a backup of an older version.
 * `_change` changes the data further.
 */
async function backupOfStoredData(
  page: Page,
  _change: (data: Record<string, unknown[]>) => void = () => undefined,
): Promise<{ zip: Buffer; entryCount: number }> {
  const data: Record<string, unknown[]> = {};
  for (const key of ['SETTINGS', 'VERSION', ...ENTRY_COLLECTIONS]) {
    data[key] = (await readStoredValue<unknown[]>(page, key)) ?? [];
  }
  const [settings] = data.SETTINGS as { matomo_analytics?: boolean }[];
  delete settings.matomo_analytics;
  const [bean] = data.BEANS as StoredEntry[];
  bean.name = IMPORTED_BEAN_NAME;
  const entryCount = ENTRY_COLLECTIONS.reduce(
    (_count, _key) => _count + data[_key].length,
    0,
  );
  _change(data);
  return { zip: createBackupZip(data), entryCount };
}

/** Opens the settings from the profile and picks `zip` for the import. */
async function chooseFileToImport(page: Page, zip: Buffer): Promise<void> {
  await page
    .getByRole('tablist')
    .filter({ has: page.getByRole('tab', { name: 'Home', exact: true }) })
    .getByRole('tab', { name: 'Profile' })
    .click();
  await page.getByRole('button', { name: /^Data & backup/ }).click();
  await expect(page).toHaveURL(/\/settings\/daten$/);

  const fileChooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /^Import from file/ }).click();
  await (
    await fileChooser
  ).setFiles({
    name: 'Beanconqueror.zip',
    mimeType: 'application/zip',
    buffer: zip,
  });
}

/** The sheet while it asks, before anything is replaced. */
function importQuestion(page: Page) {
  return importSheet(page).filter({
    has: page.getByRole('heading', { name: 'Replace all data?' }),
  });
}

/**
 * Replaces the data, waits for the end and closes what follows it; `checkAxe`
 * also checks the finished sheet with axe.
 */
async function confirmImport(page: Page, checkAxe = false): Promise<void> {
  const sheet = importSheet(page);
  await sheet.getByRole('button', { name: 'Back up and replace' }).click();
  const done = sheet.getByRole('heading', { name: 'Import finished' });
  await expect(done).toBeVisible();
  // The title takes the focus, so it is read first.
  await expect(done).toBeFocused();
  await expect(sheet.getByText('Import successful')).toBeVisible();
  if (checkAxe) {
    await expectNoAxeViolations(page);
  }
  await sheet.getByRole('button', { name: 'Done', exact: true }).click();
  // The device keeps its answer to the analytics question; it is not asked again.
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

test.beforeEach(async ({ page }) => {
  await startWithFirstBrew(page);
});

test('an import compares device and file first and says that the browser saves no backup', async ({
  page,
}) => {
  const { zip } = await backupOfStoredData(page);
  const beansBefore = await readStoredValue<StoredEntry[]>(page, 'BEANS');

  await chooseFileToImport(page, zip);

  const question = importQuestion(page);
  await expect(question).toBeVisible();
  // The file holds what the device holds.
  await expect(question.getByRole('row', { name: /^Brews/ })).toHaveText(
    /Brews\s*1\s*1/,
  );
  await expect(question).toContainText(
    'In the browser, no backup of your current data is saved first.',
  );
  await expectNoAxeViolations(page);
  await question.getByRole('button', { name: 'Cancel' }).click();
  await expect(question).toBeHidden();

  // Declined: nothing was imported.
  expect(await readStoredValue(page, 'BEANS')).toEqual(beansBefore);
  expect(await readStoredValue(page, 'LAST_RESTORE')).toBeNull();
});

test('in the browser the import runs without a backup file', async ({
  page,
  native,
}) => {
  const { zip, entryCount } = await backupOfStoredData(page);
  const [beanBefore] =
    (await readStoredValue<StoredEntry[]>(page, 'BEANS')) ?? [];

  await chooseFileToImport(page, zip);
  const started = Date.now();
  await confirmImport(page, true);

  const [bean] = (await readStoredValue<StoredEntry[]>(page, 'BEANS')) ?? [];
  expect(bean.name).toBe(IMPORTED_BEAN_NAME);
  // Imported entries keep the change info they came with.
  expect(bean.config).toEqual(beanBefore.config);
  const note = await readStoredValue<StoredRestoreNote>(page, 'LAST_RESTORE');
  expect(note).toEqual({
    last_restore_at: expect.any(Number),
    source: 'import',
    record_count: entryCount,
    file_name: 'Beanconqueror.zip',
  });
  expect(note!.last_restore_at).toBeGreaterThanOrEqual(started);
  // No file was written. Console errors fail the test (see fixtures.ts).
  const fileCalls = (await native.calls()).filter(
    (_call) => _call.plugin === 'Filesystem',
  );
  expect(fileCalls).toEqual([]);
});

interface StoredSettings {
  bluetooth_ignore_anomaly_values: boolean;
  bluetooth_ignore_negative_values: boolean;
}

test('an import runs the data updates that a backup of an older version has not done', async ({
  page,
}) => {
  const updates = (_count: number) =>
    Array.from({ length: _count }, (_, i) => `UPDATE_${i + 1}`);
  // Before UPDATE_12, which turns these filters of the scale off.
  const { zip } = await backupOfStoredData(page, (_data) => {
    const [settings] = _data.SETTINGS as StoredSettings[];
    settings.bluetooth_ignore_anomaly_values = true;
    settings.bluetooth_ignore_negative_values = true;
    const [version] = _data.VERSION as { updatedDataVersions: string[] }[];
    version.updatedDataVersions = updates(11);
  });

  await chooseFileToImport(page, zip);
  await confirmImport(page);

  const [settings] =
    (await readStoredValue<StoredSettings[]>(page, 'SETTINGS')) ?? [];
  expect(settings.bluetooth_ignore_anomaly_values).toBe(false);
  expect(settings.bluetooth_ignore_negative_values).toBe(false);
  const [version] =
    (await readStoredValue<{ updatedDataVersions: string[] }[]>(
      page,
      'VERSION',
    )) ?? [];
  expect(version.updatedDataVersions).toEqual(
    expect.arrayContaining(updates(19)),
  );
});

test('an import points old and moved brews of a backup at one vessel each, also when the backup says the update is done', async ({
  page,
}) => {
  const carafe = {
    name: 'Carafe',
    weight: 300,
    finished: false,
    sort_index: 0,
    config: { uuid: 'vessel-00-4000-8000-000000000001', unix_timestamp: 1 },
  };
  const { zip } = await backupOfStoredData(page, (_data) => {
    const [brew] = _data.BREWS as (StoredEntry & Record<string, unknown>)[];
    // One brew moved already, a copy of it from an older app.
    const old: Record<string, unknown> = {
      ...structuredClone(brew),
      config: { ...brew.config, uuid: 'brew-00-4000-8000-000000000002' },
      vessel_name: 'Carafe ',
      vessel_weight: '300',
    };
    delete old.vessel;
    brew.vessel = carafe.config.uuid;
    _data.BREWS.push(old);
    _data.VESSEL = [carafe];
  });

  await chooseFileToImport(page, zip);
  await confirmImport(page);

  const brews =
    (await readStoredValue<Record<string, unknown>[]>(page, 'BREWS')) ?? [];
  expect(brews.map((_brew) => _brew.vessel)).toEqual([
    carafe.config.uuid,
    carafe.config.uuid,
  ]);
  expect(brews.filter((_brew) => 'vessel_name' in _brew)).toEqual([]);
  expect(
    (await readStoredValue<{ name: string }[]>(page, 'VESSEL'))?.map(
      (_vessel) => _vessel.name,
    ),
  ).toEqual(['Carafe']);
  // The list shows both brews with it.
  await openFromProfile(page, 'Vessels');
  const card = listCard(page, 'Carafe');
  await expect.poll(async () => (await cardSubline(card))[0]).toBe('2 brews');
  await expect(card.getByText('300\u00a0g', { exact: true })).toBeVisible();
});

test('the open settings show the imported settings at once', async ({
  page,
}) => {
  const { zip } = await backupOfStoredData(page, (_data) => {
    const [settings] = _data.SETTINGS as Record<string, unknown>[];
    settings.currency = 'USD';
    settings.show_archived_beans = false;
  });

  await chooseFileToImport(page, zip);
  await confirmImport(page);

  await expect(page).toHaveURL(/\/settings\/daten$/);
  await openSettings(page, 'Beans');
  await expect(
    page.getByRole('button', { name: 'Currency, USD ($)', exact: true }),
  ).toBeVisible();
  await openSettings(page, 'General');
  await expect(settingSwitch(page, 'Show archived beans')).not.toBeChecked();
});

test('an import applies black and white at once, and a backup without the choice has colours', async ({
  page,
}) => {
  const { zip: old } = await backupOfStoredData(page, (_data) => {
    const [settings] = _data.SETTINGS as Record<string, unknown>[];
    delete settings.black_and_white;
  });
  const { zip } = await backupOfStoredData(page, (_data) => {
    const [settings] = _data.SETTINGS as Record<string, unknown>[];
    settings.black_and_white = true;
  });
  expect(await inBlackAndWhite(page)).toBe(false);

  await chooseFileToImport(page, zip);
  await confirmImport(page);
  expect(await inBlackAndWhite(page)).toBe(true);

  await page.goto('/');
  await chooseFileToImport(page, old);
  await confirmImport(page);
  expect(await inBlackAndWhite(page)).toBe(false);
});

test.describe('a zip that cannot be read', () => {
  test.use({ allowedConsoleErrors: [/^Import - refused:/] });

  for (const [kind, content] of [
    ['cut off', Buffer.from('no zip')],
    ['empty', Buffer.alloc(0)],
  ] as const) {
    test(`is refused when it is ${kind}, says nothing was changed and sets the cause apart below`, async ({
      page,
    }) => {
      const beansBefore = await readStoredValue<StoredEntry[]>(page, 'BEANS');

      await chooseFileToImport(page, content);

      const alert = page
        .getByRole('alertdialog')
        .filter({ hasText: 'This file is not a BeanConqueror backup.' });
      await expect(alert).toBeVisible();
      const details = alert.locator('.alert-details');
      await expect(details.locator('p')).toHaveText([
        'Technical details:',
        /^The zip file cannot be read: \S/,
      ]);
      // Screen readers hear the message first, then the details.
      await expect(alert).toHaveAccessibleDescription(
        /^This file is not a BeanConqueror backup\. Nothing was imported, your data is unchanged\..*Technical details:\s*The zip file cannot be read: \S/,
      );
      // Set apart: below the message, with a line above it.
      const message = await alert.locator('.alert-message').boundingBox();
      const section = await details.boundingBox();
      expect(section!.y).toBeGreaterThan(message!.y);
      await expect(details).not.toHaveCSS('border-top-style', 'none');
      await expect(importQuestion(page)).toHaveCount(0);

      await alert.getByRole('button', { name: 'Ok' }).click();
      await expect(alert).toBeHidden();
      expect(await readStoredValue(page, 'BEANS')).toEqual(beansBefore);
    });
  }
});

test.describe('a file that is no backup', () => {
  test.use({ allowedConsoleErrors: [/^Import - refused:/] });

  test('is refused before the question, with the reason set apart below', async ({
    page,
  }) => {
    const beansBefore = await readStoredValue<StoredEntry[]>(page, 'BEANS');

    await chooseFileToImport(
      page,
      createBackupZip({ recipes: [{ name: 'V60' }], version: 3 }),
    );

    const alert = page
      .getByRole('alertdialog')
      .filter({ hasText: 'This file is not a BeanConqueror backup.' });
    await expect(alert).toBeVisible();
    await expect(alert).toHaveAccessibleDescription(
      /^This file is not a BeanConqueror backup\. Nothing was imported, your data is unchanged\..*Technical details:\s*The file holds no list SETTINGS, BEANS, BREWS$/,
    );
    await expect(importQuestion(page)).toHaveCount(0);

    await alert.getByRole('button', { name: 'Ok' }).click();
    await expect(alert).toBeHidden();
    expect(await readStoredValue(page, 'BEANS')).toEqual(beansBefore);
    expect(await readStoredValue(page, 'LAST_RESTORE')).toBeNull();
  });
});

test.describe('the chooser of the automatic backups', () => {
  test('finds none in the browser and imports nothing', async ({ page }) => {
    const beansBefore = await readStoredValue<StoredEntry[]>(page, 'BEANS');
    await openAutomaticBackups(page);

    await expect(
      page.getByRole('heading', { name: 'No automatic backups found' }),
    ).toBeVisible();
    await expect(page.getByRole('radio')).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Import', exact: true }),
    ).toBeDisabled();

    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await readStoredValue(page, 'BEANS')).toEqual(beansBefore);
    expect(await readStoredValue(page, 'LAST_RESTORE')).toBeNull();
  });
});
