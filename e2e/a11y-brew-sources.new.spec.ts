import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { expectNoAxeViolations, setDarkTheme } from './support/axe';
import { BREW_TEST_START, brewField, openAddBrew } from './support/brew-form';
import { startWithFirstBrew } from './support/first-brew';
import { toastButton } from './support/toast';

/**
 * The values of a new brew come from an earlier one, and whoever takes another one sees what that
 * has changed. Each sheet is a dialog of its own: it has the focus, and gives it back.
 */
const dose = (page: Page) => brewField(page, /^Dose/);
/** The line below the title. */
const line = (page: Page) =>
  page.getByRole('button', { name: /^Filled in like / });
const title = (page: Page, name: string) =>
  page.getByRole('heading', { level: 1, name, exact: true });
const key = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });

async function expectNoFault(page: Page): Promise<void> {
  for (const dark of [false, true]) {
    await setDarkTheme(page, dark);
    await expectNoAxeViolations(page);
  }
}

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: BREW_TEST_START });
  await startWithFirstBrew(page, BREW_TEST_START, (data) => {
    const [settings] = data.SETTINGS;
    settings.manage_parameters.set_last_coffee_brew = true;
    const [last] = data.BREWS;
    last.grind_size = '24';
    const dayBefore = structuredClone(last);
    dayBefore.config.uuid = 'the day before';
    dayBefore.config.unix_timestamp -= 86_400;
    dayBefore.grind_size = '22';
    dayBefore.grind_weight = 17;
    data.BREWS.push(dayBefore);
  });
  await openAddBrew(page);
});

test('another earlier brew shows what it has changed, and goes with "Undo"', async ({
  page,
}) => {
  await expect(dose(page)).toHaveValue('18');
  await line(page).click();

  await expect(title(page, 'Filled in like')).toBeFocused();
  await expect(page.getByRole('radio')).toHaveCount(2);
  await expect(page.getByRole('radio').first()).toBeChecked();
  await expectNoFault(page);
  await page.getByRole('radio', { name: /Dose 17 grams/ }).click();

  await expect(title(page, 'Preset changed')).toBeFocused();
  await expect(page.getByRole('radio')).toHaveCount(0);
  await expect(page.getByRole('listitem')).toHaveText(
    /18 grams before, now 17/,
  );
  await expectNoFault(page);
  // ✕ is called so as well.
  await key(page, 'Close').last().click();

  // The line of the change opens it again.
  const changed = page.getByRole('button', { name: /: 2 new values$/ });
  await expect(changed).toBeFocused();
  await expect(dose(page)).toHaveValue('17');
  await changed.click();
  await expect(title(page, 'Preset changed')).toBeFocused();
  await key(page, 'Undo').click();

  await expect(dose(page)).toHaveValue('18');
  await expect(changed).toHaveCount(0);
  await expect(line(page)).toBeFocused();
});

test('"Clear preset" leaves the recipe out, until its message brings it back', async ({
  page,
}) => {
  await line(page).click();
  await key(page, 'Clear preset').click();

  await expect(dose(page)).toHaveValue('');
  await expect(line(page)).toHaveCount(0);
  const undo = toastButton(page, 'Preset cleared', 'Undo');
  // It stays as long as it has the focus: the check takes longer than its time on a busy runner.
  await undo.focus();
  await expectNoFault(page);
  await undo.click();

  await expect(dose(page)).toHaveValue('18');
  await expect(line(page)).toBeFocused();
});
