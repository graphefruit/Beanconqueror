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
 * YOU and one whose own parameters hide every timed field and most of the others.
 */

/** Scrolls the content of the form, which holds `element`. */
type ScrollableContent = HTMLElement & {
  scrollToTop(): Promise<void>;
  scrollToBottom(): Promise<void>;
};

/**
 * Takes one picture at the top of the open form, one at its blocks with graph and timer, and one
 * at its end. The form is one list without sections, so these places exist for every method.
 */
async function shootForm(page: Page, name: string): Promise<void> {
  // The brew time shows nothing at first and 00:00 shortly after.
  const time = brewField(page, 'Brew time');
  if ((await time.count()) > 0) {
    await expect(time).toHaveValue('00:00');
  }
  const blocks = page.getByRole('group', { name: 'Devices' });
  await blocks.evaluate((element) =>
    (element.closest('ion-content') as ScrollableContent).scrollToTop(),
  );
  await expect(page).toHaveScreenshot(`${name}-top.png`);
  await blocks.evaluate((element) => element.scrollIntoView());
  await expect(page).toHaveScreenshot(`${name}-blocks.png`);
  await blocks.evaluate((element) =>
    (element.closest('ion-content') as ScrollableContent).scrollToBottom(),
  );
  await expect(page).toHaveScreenshot(`${name}-end.png`);
}

async function openAdd(page: Page): Promise<void> {
  await page
    .getByRole('button', { name: 'New brew' })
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

  await openAdd(page);
  await chooseMethod(page, 'Kalita Wave');
  await shootForm(page, 'add-custom');
  await chooseMethod(page, 'Portafilter');
  await shootForm(page, 'add-espresso');
  await chooseMethod(page, 'Sanremo');
  await expect(
    page.getByRole('img', { name: 'Device connection: Connected' }),
  ).toBeVisible();
  await shootForm(page, 'add-sanremo');
  await chooseMethod(page, 'V60');
  await shootForm(page, 'add-filter');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page
    .getByRole('alertdialog', { name: /^Are you sure\?/ })
    .getByRole('button', { name: 'Yes' })
    .click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await brewAction(page, 'Edit');
  await page.getByRole('button', { name: 'Save' }).click({ trial: true });
  await shootForm(page, 'edit-filter');
  await chooseMethod(page, 'Sanremo');
  await shootForm(page, 'edit-sanremo');
});
