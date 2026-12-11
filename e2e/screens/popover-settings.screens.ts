import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { openBeansTab } from '../support/beans';
import { BREW_TEST_START, brewField, openAddBrew } from '../support/brew-form';
import { startWithFirstBrew } from '../support/first-brew';
import { seedDatabase } from '../support/seed';
import {
  devicePage,
  openDevicePage,
  startOnSettings,
  switchOff,
  switchOn,
} from '../support/settings';
import { generateDataSet, isOpenBrew } from '../support/synthetic-data';

/**
 * The shared dialogs and cards that read or change settings (time dialog, QR code information,
 * Bluetooth search, brew graph), for `pnpm e2e:screens` (see playwright.screens.config.ts). The
 * meticulous help is never shown.
 */

const shot = (page: Page, name: string) =>
  expect(page).toHaveScreenshot(`${name}.png`);

/** Angular's development hooks, which the E2E build keeps (see `e2e/tools/build-server.ts`). */
interface AngularDevHooks {
  getComponent(element: Element): unknown;
}

test('time dialog with hours hidden', async ({ page }) => {
  await page.clock.install({ time: BREW_TEST_START });
  await startWithFirstBrew(page, BREW_TEST_START);
  await openAddBrew(page);
  await brewField(page, 'Brew time').click();
  await expect(
    page.getByRole('textbox', { name: 'Seconds', exact: true }),
  ).toBeVisible();
  // A trial click waits until the sheet has finished sliding in.
  await page.getByRole('button', { name: 'Choose' }).click({ trial: true });
  await switchOff(page.getByRole('checkbox', { name: 'Show hours' }));
  await expect(
    page.getByRole('textbox', { name: 'Hours', exact: true }),
  ).toHaveCount(0);
  await shot(page, 'time-dialog-without-hours');
});

test('QR code information', async ({ page }) => {
  await page.clock.install({ time: BREW_TEST_START });
  await startWithFirstBrew(page, BREW_TEST_START);
  await openBeansTab(page);
  // The browser cannot scan, so the information is opened as a scan opens it.
  await page.evaluate(() => {
    const ng = (window as unknown as { ng: AngularDevHooks }).ng;
    const beans = ng.getComponent(document.querySelector('beans')!) as {
      uiBeanHelper: { __checkQRCodeScannerInformationPage(): Promise<void> };
    };
    void beans.uiBeanHelper.__checkQRCodeScannerInformationPage();
  });
  const dontShow = page.getByRole('checkbox', { name: "Don't show again" });
  await expect(dontShow).toBeVisible();
  await dontShow.click();
  await expect(dontShow).toBeChecked();
  await shot(page, 'qr-information');
});

test.describe('Bluetooth search', () => {
  // The browser has no Bluetooth plugin; the search logs that it could not start.
  test.use({ allowedConsoleErrors: [/startScanWithOptions/] });

  test('finds nothing', async ({ page }) => {
    await startOnSettings(page, undefined, 'Devices');
    await openDevicePage(page, 'Scale');
    await devicePage(page)
      .getByRole('button', { name: 'Connect', exact: true })
      .click();
    const notOn = page.getByRole('alertdialog').filter({
      hasText: 'Bluetooth not activated, please activate to work properly',
    });
    await notOn.getByRole('button', { name: 'Ok' }).click();
    await expect(
      page.getByRole('dialog', { name: 'Search Bluetooth Devices' }),
    ).toBeVisible();
    await expect(
      page
        .locator('app-bluetooth-device-chooser-popover')
        .getByText(
          /^Bluetooth is turned off or BeanConqueror may not use it\./,
        ),
    ).toBeVisible();
    await shot(page, 'bluetooth-search');
  });
});

test('graph of a brew card', async ({ page }) => {
  const data = generateDataSet({ brews: 3, beans: 2, archivedBeanShare: 0 });
  const withGraph = data.BREWS.find((brew) => isOpenBrew(data, brew));
  data.BREWS.forEach((brew) => {
    brew.flow_profile =
      brew === withGraph ? `brews/${brew.config.uuid}_flow_profile.json` : '';
  });
  await seedDatabase(page, data);
  await page.goto('/');
  await expect(page).toHaveURL(/\/home\/dashboard$/);
  // Shown the way the router does, without a reload.
  await page.evaluate(() => {
    history.pushState({}, '', '/home/brews');
    dispatchEvent(new PopStateEvent('popstate'));
  });
  const card = page
    .locator('brew-information')
    .filter({ visible: true })
    .filter({ has: page.locator('graph-display-card') });
  await card.locator('.swiper-pagination-bullet').nth(1).click();
  const graph = card.locator('graph-display-card');
  await expect(graph.locator('.uplot canvas')).toBeVisible();
  await expect(graph).toHaveScreenshot('brew-graph.png');
});
