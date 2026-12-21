import { expect, type Locator, type Page } from '@playwright/test';

import { BEANS, createBeanDataSet, type BeanDataSet } from './bean-data';
import { BEAN_TEST_NOW, findBean, openBeansTab, seededBean } from './beans';
import { brewField } from './brew-form';
import { startWithFirstBrew, type FirstBrewData } from './first-brew';
import { seedDatabase } from './seed';
import { openSettings } from './settings';

/**
 * The shared dialogs that several areas open (time, photos, cloud models, start error, data
 * corruption, automatic backups), for their specs and `e2e/screens/shared-overlays.screens.ts`.
 * Ionic projects the content of a dialog into it, so the content is found from the page.
 */

/** Angular's development hooks, which the E2E build keeps (see `e2e/tools/build-server.ts`). */
interface AngularDevHooks {
  getComponent(element: Element): unknown;
}

/**
 * Opens the dialog that the start shows when a collection cannot be read. The browser cannot
 * get there: a read that fails ends in the database question first.
 */
export async function showStartError(page: Page): Promise<void> {
  await page.evaluate(() => {
    const ng = (window as unknown as { ng: AngularDevHooks }).ng;
    const app = ng.getComponent(document.querySelector('app-root')!) as {
      uiAlert: { showAppShetItSelfMessage(): Promise<void> };
    };
    void app.uiAlert.showAppShetItSelfMessage();
  });
  await expect(page.getByRole('dialog', { name: 'ERROR' })).toBeVisible();
}

/** Counts of the stored data and of the backup, as the corruption check passes them. */
export const CORRUPTION_COUNTS = {
  actual: { BEANS: 1, BREWS: 0, PREPARATION: 1, MILL: 1 },
  backup: {
    BEANS: [{}, {}],
    BREWS: [{}, {}, {}],
    PREPARATION: [{}],
    MILL: [{}],
  },
};

/**
 * Opens the data corruption question, which the backup check at the start of the app opens; the
 * browser has no backup file. `answer` resolves with whether the backup is to be imported.
 */
export async function showDataCorruption(
  page: Page,
): Promise<{ answer: Promise<boolean> }> {
  const answer = page.evaluate((counts) => {
    const ng = (window as unknown as { ng: AngularDevHooks }).ng;
    const app = ng.getComponent(document.querySelector('app-root')!) as {
      uiExportImportHelper: {
        showDataCorruptionPopover(
          actual: object,
          backup: object,
        ): Promise<boolean>;
      };
    };
    return app.uiExportImportHelper.showDataCorruptionPopover(
      counts.actual,
      counts.backup,
    );
  }, CORRUPTION_COUNTS);
  await expect(
    page.getByRole('dialog', { name: 'Data corruption found' }),
  ).toBeVisible();
  // In an object: an async function would wait for a promise it returns.
  return { answer };
}

export const timeField = (page: Page): Locator => brewField(page, 'Brew time');

export const timeInput = (page: Page, name: string): Locator =>
  page.getByRole('textbox', { name, exact: true });

/** Opens the time dialog from the time of the brew form. */
export async function openTimeDialog(page: Page): Promise<void> {
  await timeField(page).click();
  await expect(timeInput(page, 'Seconds')).toBeVisible();
}

export const MODELS_URL = 'https://api.openai.com/v1/models';

/**
 * Starts with OpenAI as the provider of the bean import, with `model` stored,
 * and opens the settings.
 */
export async function openSettingsWithOpenAi(
  page: Page,
  now: Date = new Date(),
  model = '',
): Promise<void> {
  await startWithFirstBrew(page, now, (data: FirstBrewData) => {
    Object.assign(data.SETTINGS[0], {
      ai_provider: 'OPENAI',
      cloud_ai_api_key: 'sk-test',
      cloud_ai_model: model,
    });
  });
  await openSettings(page, 'Privacy & connections');
}

/** The row of the settings that shows the model and opens its chooser. */
export function modelRow(page: Page): Locator {
  return page.getByRole('button', { name: /^Model, / });
}

/** Opens the cloud model chooser of the settings. */
export async function openModelChooser(page: Page): Promise<void> {
  await modelRow(page).click();
  await expect(
    page.getByRole('dialog', { name: 'Select model' }),
  ).toBeVisible();
}

/** Opens the chooser of the automatic backups from the settings. */
export async function openAutomaticBackups(page: Page): Promise<void> {
  await openSettings(page, 'Data & backup');
  await page.getByRole('button', { name: /^Restore automatic backup/ }).click();
  await expect(
    page.getByRole('dialog', { name: 'Import automatic backup file' }),
  ).toBeVisible();
}

/**
 * Starts with the bean test data, the blend carrying `photos` (addresses of images of the app, as
 * the web build cannot read photo files), and returns the blend's card and the data.
 */
export async function startWithBeanPhotos(
  page: Page,
  photos: readonly string[],
): Promise<{ card: Locator; data: BeanDataSet }> {
  const data = createBeanDataSet({ now: BEAN_TEST_NOW });
  seededBean(data, BEANS.blend).attachments = [...photos];
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, data);
  await page.goto('/');
  await openBeansTab(page);
  return { card: await findBean(page, BEANS.blend), data };
}

/**
 * The photos of an entry in full (gallery, or a photo of a form), titled
 * after the entry. Ionic puts the content of a dialog into it through a slot,
 * so the dialog is found by its element: the dark modal of the photos.
 */
export const photoGallery = (page: Page, name: string): Locator =>
  // eslint-disable-next-line playwright/no-raw-locators -- see above
  page.locator('ion-modal.bq-always-dark').filter({
    has: page.getByRole('heading', { level: 1, name, exact: true }),
  });

/** Photo `index` (from 1) of `count` in a gallery or a photo of a form, named after its entry. */
export const galleryPhoto = (
  gallery: Locator,
  name: string,
  index: number,
  count: number,
): Locator =>
  gallery.getByRole('img', {
    name: `${name}, photo ${index} of ${count}`,
    exact: true,
  });
