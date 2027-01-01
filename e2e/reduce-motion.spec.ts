import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { pressHardwareBack } from './support/back-button';
import { connectMachine } from './support/baristamode';
import { startWithFirstBrew } from './support/first-brew';
import {
  createPreparationDataSet,
  PREPARATIONS,
  seededPreparation,
  startAppWith,
} from './support/preparations';
import {
  settingSwitch,
  startOnSettings,
  storedSetting,
  switchOn,
} from './support/settings';
import { SANREMO_URL } from './support/synthetic-data';

/**
 * "Reduce motion" (the app's setting or the system's) turns off Ionic's page
 * changes and overlays through Ionic's global config, and the app's own CSS
 * motion through an attribute on the document element.
 */

async function motionState(page: Page): Promise<{
  attribute: string | null;
  ionicAnimated: unknown;
}> {
  return page.evaluate(() => ({
    attribute: document.documentElement.getAttribute('data-pref-reduce-motion'),
    ionicAnimated: (
      window as Window & {
        Ionic?: { config?: { get(key: string): unknown } };
      }
    ).Ionic?.config?.get('animated'),
  }));
}

test('the app setting turns the motion off', async ({ page }) => {
  await startOnSettings(page, undefined, 'Appearance & accessibility');
  expect(await motionState(page)).toEqual({
    attribute: 'false',
    ionicAnimated: true,
  });

  await switchOn(settingSwitch(page, 'Reduce motion'));

  await expect.poll(storedSetting(page, 'reduce_motion')).toBe(true);
  expect(await motionState(page)).toEqual({
    attribute: 'true',
    ionicAnimated: false,
  });
  // Also a component rule with an id loses its animation.
  expect(
    await page.evaluate(() => {
      const style = document.createElement('style');
      style.textContent =
        '@keyframes motion-probe { to { opacity: 0; } } #motion-probe { animation: motion-probe 1s infinite; }';
      const probe = document.createElement('div');
      probe.id = 'motion-probe';
      document.body.append(style, probe);
      const running = probe.getAnimations().length;
      style.remove();
      probe.remove();
      return running;
    }),
  ).toBe(0);
  // Ionic stops these only for the system setting; the app setting reaches
  // into their shadow roots through the custom properties.
  expect(
    await page.evaluate(() =>
      (
        [
          ['ion-segment-button', '--indicator-transition'],
          ['ion-toggle', '--handle-transition'],
          ['ion-checkbox', '--transition'],
          ['ion-fab-button', '--transition'],
        ] as const
      ).map(([tag, property]) => {
        const element = document.createElement(tag);
        document.body.append(element);
        const value = getComputedStyle(element)
          .getPropertyValue(property)
          .trim();
        element.remove();
        return value;
      }),
    ),
  ).toEqual(['none', 'none', 'none', 'none']);
  // A page change then runs without an animation.
  await pressHardwareBack(page);
  await expect(page).not.toHaveURL(/\/settings\/darstellung$/);
  expect(
    await page.evaluate(
      () =>
        document
          .getAnimations()
          .filter((animation) => animation.playState === 'running').length,
    ),
  ).toBe(0);
});

test('the system setting turns the motion off while the app is open', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await startWithFirstBrew(page);
  expect(await motionState(page)).toEqual({
    attribute: 'true',
    ionicAnimated: false,
  });

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect
    .poll(() => motionState(page))
    .toEqual({
      attribute: 'false',
      ionicAnimated: true,
    });
});

test('what runs turns its bean, and says it by its word alone with less motion', async ({
  page,
}) => {
  const data = createPreparationDataSet();
  seededPreparation(data, PREPARATIONS.espresso).connectedPreparationDevice = {
    type: 'SANREMO_YOU',
    url: SANREMO_URL,
    bluetoothId: '',
    bluetoothName: '',
    customParams: {},
  };
  Object.assign(data.SETTINGS[0], { startup_view: '4' });
  await connectMachine(page);
  await page.route(/\/api\/(temperature|pressure)\//, (route) =>
    route.fulfill({
      status: 200,
      json: { tempGroup: 93, coffeeBoiler: 93, steamPressure: 1.5 },
    }),
  );
  await startAppWith(page, data);
  await expect(
    page.getByRole('heading', { level: 2, name: 'Sanremo YOU' }),
  ).toBeVisible();
  // The machine takes its time from now on, so the test of it keeps running.
  await page.route(`${SANREMO_URL}/**`, () => undefined);
  await page.getByRole('button', { name: /^Check connection/ }).click();
  const step = page
    .getByRole('list', { name: 'Test steps' })
    .getByRole('listitem')
    .first();
  await expect(step).toHaveText(/Reachable\s*running/);
  // The bean is hidden from screen readers: its width and how many animations it has.
  const bean = () =>
    step.evaluate((row) => {
      const icon = row.querySelector('app-busy-mark ion-icon');
      return [icon?.clientWidth, icon?.getAnimations().length];
    });
  await expect.poll(bean).toEqual([22, 1]);

  await page.emulateMedia({ reducedMotion: 'reduce' });

  await expect.poll(bean).toEqual([22, 0]);
  await expect(step).toHaveText(/Reachable\s*running/);
});
