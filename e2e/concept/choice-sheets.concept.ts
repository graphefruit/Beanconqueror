import { test } from '../fixtures';
import { SKIPPED_FIRST_RUN_DATA } from '../support/first-run';
import { waitForAnimations } from '../support/layout';
import { seedDatabase } from '../support/seed';
import { conceptFile } from './measure';

/**
 * Every choice of the settings groups that opens the shared choice sheet, as a picture: the
 * rows of that sheet are drawn once for all of them.
 */

const GROUPS = ['allgemein', 'darstellung', 'bohnen', 'bruehen', 'datenschutz'];

test('the choice sheets of the settings', async ({ page }, testInfo) => {
  await seedDatabase(page, {
    ...SKIPPED_FIRST_RUN_DATA,
    SETTINGS: [{ ...SKIPPED_FIRST_RUN_DATA.SETTINGS[0], theme_mode: 'DEVICE' }],
  });
  for (const group of GROUPS) {
    await page.goto(`/home/profile/settings/${group}`);
    const rows = page
      .locator('app-choice-row button[aria-haspopup="dialog"]')
      .filter({ visible: true });
    await rows.first().waitFor();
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
            `card-level-sheet/choice/${testInfo.project.name}-${group}-${label}.png`,
          ),
        });
      }
      await page.keyboard.press('Escape');
      await page.locator('ion-modal').last().waitFor({ state: 'detached' });
    }
  }
});
