import { test } from '../fixtures';
import { waitForAnimations } from '../support/layout';
import {
  openSettings,
  startOnSettings,
  type SettingsGroup,
} from '../support/settings';
import { conceptFile } from './measure';

/**
 * Every choice of the settings groups that opens the shared choice sheet, as a picture: the
 * rows of that sheet are drawn once for all of them.
 */

const GROUPS: readonly SettingsGroup[] = [
  'General',
  'Appearance & accessibility',
  'Beans',
  'Brewing',
  'Privacy & connections',
];

test('the choice sheets of the settings', async ({ page }, testInfo) => {
  // On a wide tablet the groups open beside the hub, another way in; the
  // sheet is the same dialog as in the card views of this folder.
  test.skip(testInfo.project.name.startsWith('tablet'), 'phones only');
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
      const sheet = page.locator('ion-modal app-choice-sheet');
      const opened = await sheet
        .waitFor({ timeout: 2000 })
        .then(() => true)
        .catch(() => false);
      if (opened) {
        await waitForAnimations(page);
        const label = name.split(',')[0].replace(/[^\p{L}\p{N}]+/gu, '-');
        await page.screenshot({
          path: conceptFile(
            `card-level-sheet/choice/${testInfo.project.name}-${group.split(' ')[0]}-${label}.png`,
          ),
        });
      }
      await page.keyboard.press('Escape');
      await page.locator('ion-modal').last().waitFor({ state: 'detached' });
    }
  }
});
