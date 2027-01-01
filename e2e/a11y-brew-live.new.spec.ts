import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { expectScreenContract } from './support/a11y-contract';
import { expectNoAxeViolations, setDarkTheme } from './support/axe';
import { pressHardwareBack } from './support/back-button';
import {
  backToBrewButton,
  BREW_TEST_START,
  brewBar,
  brewField,
  doneButton,
  endShotByItself,
  fillBrewField,
  finishBrew,
  liveViewButton,
  openAddBrew,
  openLiveView,
  resumeButton,
  startBrew,
  startButton,
} from './support/brew-form';
import { startWithFirstBrew } from './support/first-brew';
import { tabKey } from './support/keyboard';

/**
 * The live view of a brew lies over its form, before the start as well. It is no dialog of its own:
 * back and Escape lead from it into the form, and only from there out of that. A sheet over it ends
 * above the bar of the brew.
 */
const liveView = (page: Page) =>
  page.getByRole('region', { name: 'Live view', exact: true });

test.describe('the live view', () => {
  test.beforeEach(async ({ page }) => {
    await startWithFirstBrew(page);
    await openAddBrew(page);
  });

  test('waits for the brew, which starts from there, and closes with its end', async ({
    page,
  }) => {
    await openLiveView(page);
    await expect(liveView(page)).toBeVisible();
    await expect(backToBrewButton(page)).toBeFocused();
    await expect(startButton(page)).toBeVisible();

    await startBrew(page);
    await expect(liveView(page)).toBeVisible();

    await finishBrew(page);
    await expect(liveView(page)).toHaveCount(0);
  });

  for (const [way, leave] of Object.entries({
    'the back button of the phone': pressHardwareBack,
    Escape: (page: Page) => page.keyboard.press('Escape'),
  })) {
    test(`closes alone with ${way}, before the brew and in it`, async ({
      page,
    }) => {
      await openLiveView(page);
      await leave(page);
      await expect(liveView(page)).toHaveCount(0);
      await expect(liveViewButton(page)).toBeFocused();
      await expect(startButton(page)).toBeVisible();

      await openLiveView(page);
      await startBrew(page);
      await leave(page);
      await expect(liveView(page)).toHaveCount(0);
      await expect(doneButton(page)).toBeVisible();
      await expect(page.getByRole('dialog')).toHaveCount(1);
    });
  }

  test('has a name for everything, light and dark, before the brew and in it', async ({
    page,
  }) => {
    await openLiveView(page);
    for (const step of [() => Promise.resolve(), () => startBrew(page)]) {
      await step();
      for (const dark of [false, true]) {
        await setDarkTheme(page, dark);
        await expectScreenContract(page, { heading: 'V60' });
      }
    }
  });
});

test.describe('a sheet over the live view', () => {
  const view = (page: Page) =>
    page.getByRole('button', { name: 'View', exact: true });
  const close = (page: Page) =>
    page.getByRole('button', { name: 'Close', exact: true }).last();
  const sheet = (page: Page, name: string) =>
    page.getByRole('dialog', { name, exact: true });
  const top = async (locator: Locator) => (await locator.boundingBox())!.y;

  test('ends above the bar of the brew and leaves that alone in reach', async ({
    page,
  }) => {
    await startWithFirstBrew(page);
    await openAddBrew(page);
    await openLiveView(page);
    await startBrew(page);
    const keys = brewBar(page).getByRole('button');
    const last = page.getByRole('button', { name: 'Choose reference curve' });

    await view(page).focus();
    await page.keyboard.press('Enter');
    await expect(sheet(page, 'View')).toBeVisible();
    // A trial click waits until it has slid in.
    await close(page).click({ trial: true });
    await expect(page.getByRole('dialog')).toHaveCount(2);
    await expect(keys.last()).toBeVisible();
    await expect(view(page)).toHaveCount(0);
    await expect(backToBrewButton(page)).toHaveCount(0);
    expect(await top(last)).toBeLessThan(await top(keys.last()));

    // From the end of the sheet Tab goes on to the bar, and from there to the
    // sheet; Shift+Tab goes the same way back.
    await last.focus();
    await page.keyboard.press(tabKey(page));
    await expect(keys.first()).toBeFocused();
    await keys.last().focus();
    await page.keyboard.press(tabKey(page));
    await expect(close(page)).toBeFocused();
    await page.keyboard.press(tabKey(page, true));
    await expect(keys.last()).toBeFocused();
    await keys.first().focus();
    await page.keyboard.press(tabKey(page, true));
    await expect(last).toBeFocused();

    for (const dark of [false, true]) {
      await setDarkTheme(page, dark);
      await expectNoAxeViolations(page);
    }

    await page.keyboard.press('Escape');
    await expect(sheet(page, 'View')).toHaveCount(0);
    await expect(view(page)).toBeFocused();
    await expect(liveView(page)).toBeVisible();
  });

  test('closes as the shot ends by itself, and a time that is still typed counts', async ({
    page,
  }) => {
    await page.clock.install({ time: BREW_TEST_START });
    await startWithFirstBrew(page, BREW_TEST_START, (data) => {
      const [method] = data.PREPARATION;
      const [settings] = data.SETTINGS;
      Object.assign(method, { type: 'PORTAFILTER', style_type: 'ESPRESSO' });
      Object.assign(settings.brew_by_weight_webhook, {
        active: true,
        url: 'http://plug.local',
      });
    });
    await openAddBrew(page);
    await fillBrewField(page, /^Stop at weight/, '36');
    await openLiveView(page);
    await startBrew(page);
    // The bar has room for one mark, and the scale finds the next one.
    await page.getByRole('button', { name: 'Set pre-infusion time' }).click();
    await page.clock.runFor(12_000);

    await page.getByRole('button', { name: /^First drip 0:\d\d/ }).click();
    await expect(sheet(page, 'First drip')).toBeVisible();
    await page
      .getByRole('textbox', { name: 'First drip', exact: true })
      .fill('0:03');
    await endShotByItself(page);
    await page.clock.runFor(1000);

    await expect(sheet(page, 'First drip')).toHaveCount(0);
    await expect(liveView(page)).toHaveCount(0);
    await expect(resumeButton(page)).toBeVisible();
    await expect(brewField(page, /^First/)).toHaveValue(/^0:03/);
  });
});

test('"Start" opens the live view by itself, and the focus stays on that button', async ({
  page,
}) => {
  await startWithFirstBrew(page, undefined, ({ SETTINGS: [settings] }) => {
    settings.bluetooth_scale_maximize_on_start_timer = true;
  });
  await openAddBrew(page);

  await startButton(page).focus();
  await page.keyboard.press('Enter');

  await expect(liveView(page)).toBeVisible();
  await expect(doneButton(page)).toBeFocused();

  await page.keyboard.press('Enter');
  await expect(resumeButton(page)).toBeVisible();
  await expect(liveView(page)).toHaveCount(0);
});
