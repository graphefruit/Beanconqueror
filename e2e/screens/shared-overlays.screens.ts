import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { BEANS } from '../support/bean-data';
import {
  BREW_TEST_START,
  brewField,
  openAddBrew,
  WATER,
} from '../support/brew-form';
import { startWithFirstBrew } from '../support/first-brew';
import {
  MODELS_URL,
  openAutomaticBackups,
  openModelChooser,
  openSettingsWithOpenAi,
  openTimeDialog,
  photoSlides,
  showDataCorruption,
  showStartError,
  startWithBeanPhotos,
  timeInput,
} from '../support/overlays';
import { openFromProfile } from '../support/profile';

/**
 * The shared dialogs and display parts (photos, brew ratio), for `pnpm e2e:screens` (see
 * playwright.screens.config.ts). The loading dialog belongs to another change; the meticulous help
 * is never shown.
 */

const shot = (page: Page, name: string) =>
  expect(page).toHaveScreenshot(`${name}.png`);

/** A fixed clock, so the dates behind a dialog do not change. */
const fixClock = (page: Page) => page.clock.install({ time: BREW_TEST_START });

test('time dialog', async ({ page }) => {
  await fixClock(page);
  await startWithFirstBrew(page, BREW_TEST_START);
  await openAddBrew(page);
  await openTimeDialog(page);
  await timeInput(page, 'Minutes').fill('2');
  await timeInput(page, 'Seconds').fill('5');
  await shot(page, 'time-dialog');
});

test('cloud model chooser', async ({ page }) => {
  await page.route(MODELS_URL, (route) =>
    route.fulfill({ json: { data: [{ id: 'gpt-5' }, { id: 'gpt-4o-mini' }] } }),
  );
  await fixClock(page);
  await openSettingsWithOpenAi(page, BREW_TEST_START);
  await openModelChooser(page);
  await expect(page.getByRole('button', { name: /^gpt-5/ })).toBeVisible();
  await shot(page, 'model-chooser');
});

test('cloud model chooser without models', async ({ page }) => {
  await page.route(MODELS_URL, (route) =>
    route.fulfill({ json: { data: [] } }),
  );
  await fixClock(page);
  await openSettingsWithOpenAi(page, BREW_TEST_START);
  await openModelChooser(page);
  await expect(page.getByText('No models found.')).toBeVisible();
  await shot(page, 'model-chooser-empty');
});

test('start error', async ({ page }) => {
  await fixClock(page);
  await startWithFirstBrew(page, BREW_TEST_START);
  await showStartError(page);
  await shot(page, 'start-error');
});

test('data corruption question', async ({ page }) => {
  await fixClock(page);
  await startWithFirstBrew(page, BREW_TEST_START);
  const { answer } = await showDataCorruption(page);
  await shot(page, 'data-corruption');
  // A test must not end while the page still waits for the answer.
  await page.getByRole('button', { name: "Don't import backup" }).click();
  expect(await answer).toBe(false);
});

test.describe('automatic backups', () => {
  // See import-backup.spec.ts: the listing throws in the browser.
  test.use({
    allowedConsoleErrors: [
      /^ERROR Error: File system operations are only supported on native platforms\./,
    ],
  });

  test('chooser without backups', async ({ page }) => {
    await fixClock(page);
    await startWithFirstBrew(page, BREW_TEST_START);
    await openAutomaticBackups(page);
    await expect(
      page.getByRole('heading', { name: 'No automatic backups found' }),
    ).toBeVisible();
    await shot(page, 'automatic-backups-empty');
  });
});

test('photo gallery', async ({ page, baseURL }) => {
  const { card } = await startWithBeanPhotos(page, [
    `${baseURL}/assets/img/water-presets/empirical-water-spring.png`,
    `${baseURL}/assets/img/water-presets/empirical-water-glacial.png`,
  ]);
  await card.locator('async-image').click();
  await expect(photoSlides(page)).toHaveCount(2);
  await expect(photoSlides(page).first().getByRole('img')).toBeVisible();
  await shot(page, 'photo-gallery');
});

test('photos in the bean details', async ({ page, baseURL }) => {
  const { card } = await startWithBeanPhotos(page, [
    `${baseURL}/assets/img/water-presets/empirical-water-spring.png`,
    `${baseURL}/assets/img/water-presets/empirical-water-glacial.png`,
  ]);
  await card.getByText(BEANS.blend).click();
  await expect(
    page.getByRole('dialog', { name: 'Bean details' }),
  ).toBeVisible();
  const photos = page.locator('photo-view');
  await photos.scrollIntoViewIfNeeded();
  await expect(photoSlides(page)).toHaveCount(2);
  await expect(photoSlides(page).first().getByRole('img')).toBeVisible();
  await shot(page, 'bean-details-photos');
});

test('brew ratio calculator of the brew form', async ({ page }) => {
  await fixClock(page);
  await startWithFirstBrew(page, BREW_TEST_START);
  await openAddBrew(page);
  await brewField(page, 'Ground Coffee (gr)').fill('18');
  await brewField(page, WATER).fill('250');
  await page.getByRole('button', { name: 'Brew ratio calculator' }).click();
  await expect(page.getByText('1 / 13.89', { exact: true })).toBeVisible();
  // Only the sheet: how far the form behind it is scrolled depends on the fields filled.
  await expect(page.locator('app-brew-ratio-calculator')).toHaveScreenshot(
    'brew-ratio-calculator.png',
  );
});

test('brew ratio page', async ({ page }) => {
  await fixClock(page);
  await startWithFirstBrew(page, BREW_TEST_START);
  await openFromProfile(page, 'Calculations');
  await expect(page.getByText('1 / ?')).toBeVisible();
  await shot(page, 'brew-ratio-empty');
  await page.getByRole('textbox', { name: 'Ground Coffee (gr)' }).fill('15');
  await page.getByRole('textbox', { name: 'Liquid (g/mL)' }).fill('240');
  await expect(page.getByText('1 / 16.00')).toBeVisible();
  await shot(page, 'brew-ratio');
});
