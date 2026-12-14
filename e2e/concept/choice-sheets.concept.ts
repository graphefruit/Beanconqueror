import type { Page, TestInfo } from '@playwright/test';

import { expect, test } from '../fixtures';
import {
  brewFilterButton,
  brewPropertyRow,
  startWithBrews,
} from '../support/brew-list';
import { openEditForm, startWithPreparations } from '../support/preparations';
import {
  openSettings,
  startOnSettings,
  type SettingsGroup,
} from '../support/settings';
import { conceptFile } from './measure';
import { settledSheet } from './sheet';

/**
 * The users of the shared choice sheet, as pictures once the sheet stands still: every choice
 * of the settings groups, the style of a preparation method and a single property of
 * "Sort and filter". The rows of that sheet are drawn once for all of them.
 */

const GROUPS: readonly SettingsGroup[] = [
  'General',
  'Appearance & accessibility',
  'Beans',
  'Brewing',
  'Privacy & connections',
];

const CHOICE_SHEET = 'ion-modal app-choice-sheet';

async function shoot(page: Page, testInfo: TestInfo, name: string) {
  await settledSheet(page);
  const label = name.replace(/[^\p{L}\p{N}]+/gu, '-');
  await page.screenshot({
    path: conceptFile(
      `card-level-sheet/choice/${testInfo.project.name}-${label}.png`,
    ),
  });
}

async function closeSheet(page: Page) {
  await page.keyboard.press('Escape');
  await page.locator('ion-modal').last().waitFor({ state: 'detached' });
}

test.beforeEach(({ page: _page }, testInfo) => {
  // On a wide tablet the groups open beside the hub, another way in; the
  // sheet is the same dialog as in the card views of this folder.
  test.skip(testInfo.project.name.startsWith('tablet'), 'phones only');
});

test('the choice sheets of the settings', async ({ page }, testInfo) => {
  await startOnSettings(page, (settings) => {
    Object.assign(settings, { theme_mode: 'DEVICE' });
  });
  for (const group of GROUPS) {
    await openSettings(page, group);
    const rows = page
      .locator('app-choice-row button[aria-haspopup="dialog"]')
      .filter({ visible: true });
    // Not every group has a choice.
    await rows
      .first()
      .waitFor({ timeout: 3000 })
      .catch(() => undefined);
    const count = await rows.count();
    for (let index = 0; index < count; index++) {
      const name = (await rows.nth(index).getAttribute('aria-label')) ?? '';
      await rows.nth(index).click();
      const opened = await page
        .locator(CHOICE_SHEET)
        .waitFor({ timeout: 2000 })
        .then(() => true)
        .catch(() => false);
      if (opened) {
        await shoot(
          page,
          testInfo,
          `${group.split(' ')[0]}-${name.split(',')[0]}`,
        );
      }
      await closeSheet(page);
    }
  }
});

test('the style of a preparation method', async ({ page }, testInfo) => {
  await startWithPreparations(page);
  await openEditForm(page, 'V60');
  await page
    .getByRole('button', { name: /^Preparation style/ })
    .filter({ visible: true })
    .click();
  await expect(page.locator(CHOICE_SHEET)).toBeVisible();
  await shoot(page, testInfo, 'Preparation-style');
});

test('a single property of "Sort and filter"', async ({ page }, testInfo) => {
  await startWithBrews(page);
  await brewFilterButton(page).click();
  await brewPropertyRow(page, 'Rating').click();
  await expect(page.locator(CHOICE_SHEET)).toBeVisible();
  await shoot(page, testInfo, 'Filter-Rating');
});
