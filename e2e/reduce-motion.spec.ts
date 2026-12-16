import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { pressHardwareBack } from './support/back-button';
import { startWithFirstBrew } from './support/first-brew';
import {
  settingSwitch,
  startOnSettings,
  storedSetting,
  switchOn,
} from './support/settings';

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
