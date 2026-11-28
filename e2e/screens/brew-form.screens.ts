import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { BREW_TEST_START, brewAction, brewField } from '../support/brew-form';
import {
  addCustomMethod,
  addEspresso,
  addSanremo,
  chooseMethod,
  connectSanremo,
  globalParameters,
} from '../support/brew-methods';
import { startWithFirstBrew } from '../support/first-brew';

/**
 * The brew form per kind of preparation method, for `pnpm e2e:screens` (see
 * playwright.screens.config.ts): a filter method, an espresso method, one connected to a Sanremo
 * YOU and one whose own parameters hide "While brewing" and "After brewing".
 */

test.use({
  allowedConsoleErrors: [/NG0100: ExpressionChangedAfterItHasBeenChecked/],
});

const heading = (page: Page, name: string) =>
  page.getByRole('heading', { name, exact: true, level: 2 });

/** Takes one picture per section of the open form, each section scrolled to the top. */
async function shootSections(page: Page, name: string): Promise<void> {
  for (const [section, suffix] of [
    ['Before brewing', 'before'],
    ['While brewing', 'while'],
    ['After brewing', 'after'],
  ] as const) {
    const title = heading(page, section);
    if ((await title.count()) === 0) {
      continue;
    }
    await title.evaluate((element) => element.scrollIntoView());
    // The brew time shows nothing at first and 00:00 shortly after.
    const time = brewField(page, 'Time');
    if ((await time.count()) > 0) {
      await expect(time).toHaveValue('00:00');
    }
    await expect(page).toHaveScreenshot(`${name}-${suffix}.png`);
  }
}

async function openAdd(page: Page): Promise<void> {
  await page
    .getByRole('button', { name: 'Add brew' })
    .filter({ visible: true })
    .click();
  await page.getByRole('button', { name: 'Save' }).click({ trial: true });
  await expect(
    page.getByRole('button', { name: /^Bean Type, / }),
  ).toBeVisible();
}

test('brew form per method', async ({ page }) => {
  await page.clock.install({ time: BREW_TEST_START });
  await connectSanremo(page);
  await startWithFirstBrew(page, BREW_TEST_START, (data) => {
    const global = globalParameters(data);
    global.coffee_first_drip_time = true;
    global.pressure_profile = true;
    global.coffee_type = true;
    global.vessel = true;
    addEspresso(data);
    addSanremo(data);
    addCustomMethod(data, (parameters) => {
      for (const parameter of [
        'pressure_profile',
        'brew_temperature_time',
        'brew_time',
        'coffee_blooming_time',
        'coffee_first_drip_time',
        'brew_quantity',
        'coffee_type',
        'coffee_concentration',
        'rating',
        'note',
        'set_custom_brew_time',
        'attachments',
        'tds',
        'brew_beverage_quantity',
      ] as const) {
        parameters[parameter] = false;
      }
    });
  });

  // Kalita Wave sorts first.
  await openAdd(page);
  await shootSections(page, 'add-custom');
  await chooseMethod(page, 'Portafilter');
  await shootSections(page, 'add-espresso');
  await chooseMethod(page, 'Sanremo');
  await expect(
    page.getByRole('img', { name: 'Device connection: Connected' }),
  ).toBeVisible();
  await shootSections(page, 'add-sanremo');
  await chooseMethod(page, 'V60');
  await shootSections(page, 'add-filter');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page
    .getByRole('alertdialog', { name: /^Are you sure\?/ })
    .getByRole('button', { name: 'Yes' })
    .click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await brewAction(page, 'Edit');
  await page.getByRole('button', { name: 'Save' }).click({ trial: true });
  await shootSections(page, 'edit-filter');
  await chooseMethod(page, 'Sanremo');
  await shootSections(page, 'edit-sanremo');
});
