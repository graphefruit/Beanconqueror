import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { pressHardwareBack } from './support/back-button';
import { startWithFirstBrew } from './support/first-brew';
import { startOnSettings, storedSetting, switchOn } from './support/settings';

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
  await startOnSettings(page);
  expect(await motionState(page)).toEqual({
    attribute: 'false',
    ionicAnimated: true,
  });

  await switchOn(page.getByRole('checkbox', { name: /^Reduce motion/ }));

  await expect.poll(storedSetting(page, 'reduce_motion')).toBe(true);
  expect(await motionState(page)).toEqual({
    attribute: 'true',
    ionicAnimated: false,
  });
  // A page change then runs without an animation.
  await pressHardwareBack(page);
  await expect(page).not.toHaveURL(/\/settings$/);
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
