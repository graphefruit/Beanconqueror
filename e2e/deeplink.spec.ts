import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { dialogsClosed } from './support/beans';
import {
  createMillDataSet,
  millField,
  startWithMills,
  storedMills,
} from './support/mills';
import { mainTabName } from './support/texts';
import { toast } from './support/toast';

/**
 * Links the OS opens in the app (website, roaster codes, NFC tags, other apps)
 * reach it in a native callback, outside Angular. Only the native app listens
 * for them, so the test hands the link over from outside Angular the same way
 * those callbacks do; the pages and dialogs a link opens must update without
 * help from the caller.
 */

function openLink(page: Page, url: string): Promise<void> {
  return page.evaluate((link) => {
    const ng = (
      window as unknown as { ng: { getComponent(e: Element): unknown } }
    ).ng;
    const app = ng.getComponent(document.querySelector('app-root')!) as {
      intentHandlerService: { openLink(url: string): void };
    };
    app.intentHandlerService.openLink(link);
  }, url);
}

test.beforeEach(async ({ page }) => {
  await startWithMills(page, createMillDataSet());
});

test('a link opens the grinder sheet and the grinder is saved', async ({
  page,
}) => {
  await openLink(page, 'beanconqueror://NEW_MILL');

  const name = millField(page, 'Name');
  await expect(name).toBeVisible();
  await name.fill('Kinu M47');
  await page.getByRole('switch', { name: 'Grind timer' }).click();
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(toast(page, 'Grinder added successfully')).toBeVisible();
  await dialogsClosed(page);
  // After the sheet the quick action shows the start page.
  await expect(
    page.getByRole('heading', { level: 1, name: 'Home', exact: true }),
  ).toBeVisible();
  expect((await storedMills(page)).at(-1)).toMatchObject({
    name: 'Kinu M47',
    has_timer: true,
  });
});

test('a link opens the brew list', async ({ page }) => {
  await openLink(page, 'beanconqueror://OPEN_BREWS');

  await expect(page).toHaveURL(/\/home\/brews$/);
  await expect(
    page.getByRole('tab', { name: mainTabName('Brews') }),
  ).toHaveAttribute('aria-selected', 'true');
});
