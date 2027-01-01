import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { pressHardwareBack } from './support/back-button';
import { startWithSkippedFirstRun } from './support/first-run';
import {
  endLoading,
  openLoadingCard,
  tellProgress,
} from './support/loading-card';

/** The card over a page that has to wait. */

async function box(card: Locator) {
  const found = await card.boundingBox();
  expect(found).not.toBeNull();
  return found!;
}

/** Whether every word of the message lies in the card, and the card on the screen. */
async function expectAllInSight(page: Page, card: Locator): Promise<void> {
  expect(
    await card.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element.querySelector('.message')!);
      const words = range.getBoundingClientRect();
      const around = element.getBoundingClientRect();
      return (
        element.scrollHeight <= element.clientHeight &&
        words.left >= around.left &&
        words.right <= around.right &&
        words.top >= around.top &&
        words.bottom <= around.bottom
      );
    }),
  ).toBe(true);
  const { x, y, width, height } = await box(card);
  const screen = page.viewportSize()!;
  expect(x).toBeGreaterThanOrEqual(0);
  expect(y).toBeGreaterThanOrEqual(0);
  expect(x + width).toBeLessThanOrEqual(screen.width);
  expect(y + height).toBeLessThanOrEqual(screen.height);
}

test('only the end of the work closes the card, and the focus is where it was then', async ({
  page,
}) => {
  await startWithSkippedFirstRun(page);
  const home = page.getByRole('tab', { name: 'Home' });
  await page.getByRole('tab', { name: 'Beans' }).click();
  await home.focus();
  const card = await openLoadingCard(page, 'PLEASE_WAIT_DO_NOT_CLOSE_APP');
  await expect(card).toHaveText('Please wait and do not close the app...');

  expect(
    await card.evaluate((element) => element.matches(':focus-within')),
  ).toBe(false);

  await page.keyboard.press('Escape');
  await pressHardwareBack(page);
  await page.mouse.click(5, 5);
  await expect(card).toBeVisible();
  await expect(page).toHaveURL(/\/home\/beans$/);

  await endLoading(page);
  await expect(card).toHaveCount(0);
  await expect(home).toBeFocused();
});

test('its keys come below the message, which stays in its place', async ({
  page,
}) => {
  await page.clock.install();
  await startWithSkippedFirstRun(page);
  const card = await openLoadingCard(page, 'PLEASE_WAIT', { closable: true });
  const before = await box(card);
  await expect(card.getByRole('button')).toHaveCount(0);

  await page.clock.fastForward(10_000);

  const close = card.getByRole('button', { name: 'Close', exact: true });
  await expect(close).toBeVisible();
  const after = await box(card);
  expect(after.y).toBeCloseTo(before.y, 0);
  expect(after.height).toBeGreaterThan(before.height);
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(card).toHaveCount(0);
});

for (const textSize of ['100%', '200%']) {
  test.describe(`on 320 with text at ${textSize}`, () => {
    test.use({ textSize, viewport: { width: 320, height: 568 } });

    test('all of the message is in sight, and the card keeps its place while a number grows', async ({
      page,
    }) => {
      await page.clock.install();
      await startWithSkippedFirstRun(page);
      let card = await openLoadingCard(page, 'PLEASE_WAIT_DO_NOT_CLOSE_APP');
      await expectAllInSight(page, card);
      await endLoading(page);
      await expect(card).toHaveCount(0);

      card = await openLoadingCard(page, 'PLEASE_WAIT', { closable: true });
      await tellProgress(page, 'Importing 1 of 12', 0, 12);
      const { y } = await box(card);
      for (const at of [2, 9, 10, 12]) {
        await tellProgress(page, `Importing ${at} of 12`, at - 1, 12);
        await expect(card).toHaveText(`Importing ${at} of 12`);
        expect((await box(card)).y).toBeCloseTo(y, 0);
      }
      await page.clock.fastForward(10_000);
      await expect(card.getByRole('button')).toHaveCount(2);
      await expectAllInSight(page, card);
    });
  });
}

test('with less motion no bar is seen, unless it shows a number', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await startWithSkippedFirstRun(page);
  const card = await openLoadingCard(page, 'PLEASE_WAIT');
  // eslint-disable-next-line playwright/no-raw-locators -- the bar has no role, as the message says the same
  const bar = card.locator('app-rest-bar');
  await expect(bar).toBeHidden();

  await tellProgress(page, 'Importing 3 of 12', 2, 12);
  await expect(bar).toBeVisible();
});
