import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { dialogsClosed } from './support/beans';
import { BREW_TEST_START, openAddBrew } from './support/brew-form';
import { startWithFirstBrew } from './support/first-brew';
import {
  modelRow,
  MODELS_URL,
  openModelChooser,
  openSettingsWithOpenAi,
  openTimeDialog,
  showDatabaseNotRead,
  showDataLoss,
  showRestored,
  showStartError,
  timeField,
  timeInput,
} from './support/overlays';
import { readStoredValue } from './support/stored-values';

/**
 * Characterization of the shared dialogs that several areas open: the time
 * dialog, the cloud model chooser, the start error and the pages of the start
 * about the data, before they move to signals. The photo
 * gallery is covered in bean-photo.spec.ts, the chooser of the automatic
 * backups in import-backup.spec.ts.
 */

interface StoredSettings {
  brew_timer_show_hours: boolean;
  brew_timer_show_minutes: boolean;
  cloud_ai_model: string;
}

async function storedSettings(page: Page): Promise<StoredSettings> {
  const [settings] =
    (await readStoredValue<StoredSettings[]>(page, 'SETTINGS')) ?? [];
  return settings;
}

const ALL_TIME_FIELDS = ['Hours', 'Minutes', 'Seconds'];

test.describe('the time dialog', () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.install({ time: BREW_TEST_START });
    await startWithFirstBrew(page, BREW_TEST_START);
    await openAddBrew(page);
  });

  const choose = (page: Page) =>
    page.getByRole('button', { name: 'Choose', exact: true }).click();

  test('sets the brew time, keeps it on cancel and empties it with delete', async ({
    page,
  }) => {
    await expect(timeField(page)).toHaveValue('0:00');
    await openTimeDialog(page);
    for (const name of ALL_TIME_FIELDS) {
      await expect(timeInput(page, name)).toHaveValue('0');
    }
    await expect(
      page.getByRole('checkbox', { name: 'Show hours' }),
    ).toBeChecked();
    await expect(
      page.getByRole('checkbox', { name: 'Show minutes' }),
    ).toBeChecked();

    await timeInput(page, 'Minutes').fill('2');
    await timeInput(page, 'Seconds').fill('5');
    await choose(page);
    await expect(timeInput(page, 'Seconds')).toHaveCount(0);
    await expect(timeField(page)).toHaveValue('2:05');

    // The dialog starts with the time of the field.
    await openTimeDialog(page);
    await expect(timeInput(page, 'Minutes')).toHaveValue('2');
    await expect(timeInput(page, 'Seconds')).toHaveValue('5');
    await timeInput(page, 'Seconds').fill('40');
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(timeInput(page, 'Seconds')).toHaveCount(0);
    await expect(timeField(page)).toHaveValue('2:05');

    // "Delete" only empties the fields; the time changes on "Choose".
    await openTimeDialog(page);
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    for (const name of ALL_TIME_FIELDS) {
      await expect(timeInput(page, name)).toHaveValue('0');
    }
    await choose(page);
    await expect(timeField(page)).toHaveValue('0:00');
  });

  test('Enter moves to the next field and chooses in the last', async ({
    page,
  }) => {
    await openTimeDialog(page);
    await timeInput(page, 'Hours').focus();
    await page.keyboard.press('Enter');
    await expect(timeInput(page, 'Minutes')).toBeFocused();
    await timeInput(page, 'Minutes').fill('1');
    await page.keyboard.press('Enter');
    await expect(timeInput(page, 'Seconds')).toBeFocused();
    await timeInput(page, 'Seconds').fill('9');
    await page.keyboard.press('Enter');
    await expect(timeInput(page, 'Seconds')).toHaveCount(0);
    await expect(timeField(page)).toHaveValue('1:09');
  });

  test('hiding hours and minutes takes their fields away and is saved', async ({
    page,
  }) => {
    await openTimeDialog(page);
    await page.getByRole('checkbox', { name: 'Show hours' }).click();
    await expect(timeInput(page, 'Hours')).toHaveCount(0);
    await page.getByRole('checkbox', { name: 'Show minutes' }).click();
    await expect(timeInput(page, 'Minutes')).toHaveCount(0);
    await expect(timeInput(page, 'Seconds')).toBeVisible();
    await expect
      .poll(async () => {
        const settings = await storedSettings(page);
        return [
          settings.brew_timer_show_hours,
          settings.brew_timer_show_minutes,
        ];
      })
      .toEqual([false, false]);

    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await openTimeDialog(page);
    await expect(timeInput(page, 'Hours')).toHaveCount(0);
    await expect(timeInput(page, 'Minutes')).toHaveCount(0);
  });
});

test.describe('the cloud model chooser', () => {
  test('lists the models of the provider, filters them and takes the chosen one', async ({
    page,
  }) => {
    const requests: Record<string, string>[] = [];
    await page.route(MODELS_URL, (route) => {
      requests.push(route.request().headers());
      return route.fulfill({
        json: {
          data: [
            { id: 'gpt-5' },
            { id: 'text-embedding-3-small' },
            { id: 'gpt-4o-mini' },
          ],
        },
      });
    });
    await openSettingsWithOpenAi(page);

    await openModelChooser(page);
    // The provider shows below the sheet's title as well as in its row.
    await expect(page.getByText('OpenAI', { exact: true })).toHaveCount(2);
    // Sorted by name; embeddings and the like cannot read a bean label. OpenAI
    // names a model by its id, so the id is not repeated below the name.
    const entries = page.getByRole('radio', { name: /^gpt-/ });
    await expect(entries).toHaveCount(2);
    await expect(entries.nth(0)).toHaveAccessibleName('gpt-4o-mini');
    await expect(entries.nth(1)).toHaveAccessibleName('gpt-5');
    await expect(page.getByText('text-embedding-3-small')).toHaveCount(0);
    expect(requests).toHaveLength(1);
    expect(requests[0].authorization).toBe('Bearer sk-test');

    await page.getByRole('searchbox', { name: 'Search models' }).fill('4O');
    await expect(entries).toHaveCount(1);
    await expect(entries).toHaveAccessibleName('gpt-4o-mini');

    await entries.click();
    await dialogsClosed(page);
    await expect(modelRow(page)).toHaveAccessibleName('Model, gpt-4o-mini');
    await expect(modelRow(page)).toBeFocused();
    await expect
      .poll(async () => (await storedSettings(page)).cloud_ai_model)
      .toBe('gpt-4o-mini');
  });

  test('closing it keeps the model', async ({ page }) => {
    await page.route(MODELS_URL, (route) =>
      route.fulfill({ json: { data: [{ id: 'gpt-5' }] } }),
    );
    await openSettingsWithOpenAi(page);

    await openModelChooser(page);
    await expect(page.getByRole('radio', { name: 'gpt-5' })).toBeVisible();
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await dialogsClosed(page);
    await expect(modelRow(page)).toHaveAccessibleName('Model, Not chosen');
    expect((await storedSettings(page)).cloud_ai_model).toBe('');
  });

  test('shows a stored model the provider no longer lists, with nothing chosen', async ({
    page,
  }) => {
    await page.route(MODELS_URL, (route) =>
      route.fulfill({ json: { data: [{ id: 'gpt-5' }] } }),
    );
    await openSettingsWithOpenAi(page, undefined, 'gpt-4-old');
    await expect(modelRow(page)).toHaveAccessibleName('Model, gpt-4-old');

    await openModelChooser(page);
    await expect(page.getByRole('radio', { name: 'gpt-5' })).not.toBeChecked();
  });

  test('takes a name typed below the list, for a model it leaves out', async ({
    page,
  }) => {
    await page.route(MODELS_URL, (route) =>
      route.fulfill({ json: { data: [{ id: 'gpt-5' }] } }),
    );
    await openSettingsWithOpenAi(page);

    await openModelChooser(page);
    await page
      .getByRole('searchbox', { name: 'Search models' })
      .fill('ft:gpt-4o-mini:own');
    await expect(page.getByText('No models found.')).toBeVisible();
    await page.getByRole('button', { name: 'Enter model name' }).click();
    // Ionic's scroll assist shows a disabled copy of a focused field.
    const name = page.getByRole('textbox', {
      name: 'Model name',
      disabled: false,
    });
    await expect(name).toBeFocused();
    await expect(name).toHaveValue('ft:gpt-4o-mini:own');
    await page.getByRole('button', { name: 'Apply', exact: true }).click();
    await dialogsClosed(page);
    await expect(modelRow(page)).toHaveAccessibleName(
      'Model, ft:gpt-4o-mini:own',
    );
    await expect
      .poll(async () => (await storedSettings(page)).cloud_ai_model)
      .toBe('ft:gpt-4o-mini:own');
  });

  test('says when the provider offers no model', async ({ page }) => {
    await page.route(MODELS_URL, (route) =>
      route.fulfill({ json: { data: [] } }),
    );
    await openSettingsWithOpenAi(page);

    await openModelChooser(page);
    await expect(page.getByText('No models found.')).toBeVisible();
  });

  test.describe('when the provider refuses the key', () => {
    test.use({
      allowedConsoleErrors: [/^Failed to load resource: .* status of 401/],
    });

    test('the model name is typed and applied', async ({ page }) => {
      await page.route(MODELS_URL, (route) =>
        route.fulfill({
          status: 401,
          json: { error: { code: 'invalid_api_key' } },
        }),
      );
      await openSettingsWithOpenAi(page);

      await openModelChooser(page);
      await expect(
        page.getByText('Could not load models. Enter the model name.'),
      ).toBeVisible();
      await page
        .getByRole('textbox', { name: 'Model name' })
        .fill('gpt-4o-mini');
      await page.getByRole('button', { name: 'Apply', exact: true }).click();
      await dialogsClosed(page);
      await expect(modelRow(page)).toHaveAccessibleName('Model, gpt-4o-mini');
      await expect
        .poll(async () => (await storedSettings(page)).cloud_ai_model)
        .toBe('gpt-4o-mini');
    });
  });
});

test.describe('dialogs of a damaged installation', () => {
  test.beforeEach(async ({ page }) => {
    await startWithFirstBrew(page);
  });

  test('the start error explains the causes and opens the log', async ({
    page,
  }) => {
    await showStartError(page);
    await expect(
      page.getByText('BeanConqueror could not start correctly.'),
    ).toBeVisible();
    await expect(
      page
        .getByRole('list')
        .filter({ hasText: 'The app data was deleted.' })
        .getByRole('listitem'),
    ).toHaveCount(4);
    await expect(
      page.getByRole('link', { name: 'info@beanconqueror.com' }),
    ).toHaveAttribute('href', 'mailto:info@beanconqueror.com');

    await page.getByRole('button', { name: 'Copy log' }).click();
    await expect(page.locator('log-text')).toBeVisible();
  });

  test.describe('the pages of the start about the data', () => {
    test.use({
      // Logged by the start as it shows the page.
      allowedConsoleErrors: [
        /^The database could not be read, the internal backup is not imported/,
      ],
    });

    test('a backup with more entries compares the counts, says how to ask and keeps the data', async ({
      page,
    }) => {
      const { answer } = await showDataLoss(page);
      await expect(page.getByText('Date of the backup unknown')).toBeVisible();
      const table = page.getByRole('table', {
        name: 'Comparison: this device and backup',
      });
      await expect(table.getByRole('row')).toHaveText([
        /Entries\s*This device\s*Backup/,
        /Beans\s*1\s*2, more/,
        /Brews\s*0\s*3, more/,
        /Preparations\s*1\s*1/,
        /Grinders\s*1\s*1/,
      ]);
      await expect(
        table.getByRole('rowheader', { name: 'Brews', exact: true }),
      ).toBeVisible();
      // Each way says what follows (the button carries it as its description).
      await expect(
        page.getByRole('button', { name: 'Import backup' }),
      ).toBeVisible();
      await expect(
        page.getByText(
          'Replaces the data on this device; it is backed up first.',
        ),
      ).toBeVisible();

      await page.getByRole('button', { name: 'Unsure? Write to us' }).click();
      const contact = page.getByRole('alertdialog', { name: 'Unsure?' });
      await expect(contact).toContainText('info@beanconqueror.com');
      await contact.getByRole('button', { name: 'Close' }).click();
      await expect(contact).toBeHidden();

      await expect(
        page.getByText('The backup is kept and can be imported later.'),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Keep current data' }).click();
      await answer;
      await dialogsClosed(page);
    });

    test('a database that cannot be read offers to reload or to choose a backup', async ({
      page,
    }) => {
      await showDatabaseNotRead(page);
      await expect(
        page.getByText(
          'Closing the app completely and opening it again usually helps.',
        ),
      ).toBeVisible();
      await expect(
        page.getByRole('button', { name: 'Reload view' }),
      ).toBeVisible();
      await expect(
        page.getByText('Replaces the data without a backup first.'),
      ).toBeVisible();

      await page.getByRole('button', { name: 'Choose backup' }).click();
      const list = page.getByRole('dialog', {
        name: 'Choose backup',
      });
      await expect(list).toBeVisible();
      await expect(
        page.getByText(
          'The current data cannot be read and so cannot be backed up first.',
        ),
      ).toBeVisible();
      // Ionic slots the content of the list outside its dialog role.
      await page.getByRole('button', { name: 'Back', exact: true }).click();
      // Without a backup chosen it asks again.
      await expect(list).toBeHidden();
      await expect(
        page.getByRole('heading', { name: 'Your data could not be read' }),
      ).toBeVisible();
    });

    test('a database that never opens again is replaced only after a yes, and never when it opens after all', async ({
      page,
    }) => {
      await showDatabaseNotRead(page, 'renew');
      const renew = page.getByRole('button', { name: 'Make a new database' });
      await renew.click();

      // The browser holds no backup.
      const question = page.getByRole('heading', {
        name: 'Make a new database?',
      });
      await expect(question).toBeVisible();
      await expect(
        page.getByText('finds no readable latest backup'),
      ).toBeVisible();
      await expect(
        page.getByRole('button', { name: 'Unsure? Write to us' }),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Back', exact: true }).click();
      await expect(question).toBeHidden();
      await expect(renew).toBeVisible();

      await renew.click();
      const loaded = page.waitForEvent('load');
      await page.getByRole('button', { name: 'Delete and make new' }).click();
      // The database of the test opens, so it is kept and only the page loaded again.
      await loaded;
      await expect(
        page.getByRole('tab', { name: 'Brews' }).first(),
      ).toBeVisible();
      expect(
        await page.evaluate(async () =>
          (await indexedDB.databases()).map(({ name }) => name),
        ),
      ).toContain('__baristaDB');
    });

    test('data restored without asking is shown with its numbers until "Next"', async ({
      page,
    }) => {
      const { answer } = await showRestored(page, {
        counts: { BEANS: 2, BREWS: 5, PREPARATION: 1, MILL: 1 },
      });
      await expect(page.getByText('As of unknown')).toBeVisible();
      await expect(
        page.getByRole('list', { name: 'On the device' }).getByRole('listitem'),
      ).toHaveText([
        /Beans\s*2/,
        /Brews\s*5/,
        /Preparations\s*1/,
        /Grinders\s*1/,
      ]);
      await expect(
        page.getByRole('button', { name: 'Backed up before' }),
      ).toHaveCount(0);

      await page.getByRole('button', { name: 'Next' }).click();
      await answer;
      await dialogsClosed(page);
    });
  });
});
