import { expect, test } from './fixtures';
import { dialogsClosed } from './support/beans';
import {
  createMillDataSet,
  millField,
  startWithMills,
  storedMills,
} from './support/mills';
import type { NativeBoundary } from './support/native';
import { mainTabName } from './support/texts';
import { toast } from './support/toast';

/**
 * Links the OS opens in the app (website, roaster codes, NFC tags, other apps)
 * reach it through the App plugin's `appUrlOpen` event in a native callback,
 * outside Angular. The test sends that event the same way, so the pages and
 * dialogs a link opens must update without help from the caller.
 */

function openLink(native: NativeBoundary, url: string): Promise<void> {
  return native.emit('App', 'appUrlOpen', { url });
}

test.beforeEach(async ({ page, native }) => {
  await native.mockCapacitor('App', {});
  await startWithMills(page, createMillDataSet());
});

test('a link opens the grinder sheet and the grinder is saved', async ({
  page,
  native,
}) => {
  await openLink(native, 'beanconqueror://NEW_MILL');

  const name = millField(page, 'Name*');
  await expect(name).toBeVisible();
  await name.fill('Kinu M47');
  await page.getByRole('checkbox', { name: 'Has timer' }).click();
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(toast(page, 'Grinder added successfully')).toBeVisible();
  await dialogsClosed(page);
  // After the sheet the quick action shows the start page.
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
  expect((await storedMills(page)).at(-1)).toMatchObject({
    name: 'Kinu M47',
    has_timer: true,
  });
});

test('a link opens the brew list', async ({ page, native }) => {
  await openLink(native, 'beanconqueror://OPEN_BREWS');

  await expect(page).toHaveURL(/\/home\/brews$/);
  await expect(
    page.getByRole('tab', { name: mainTabName('Brews') }),
  ).toHaveAttribute('aria-selected', 'true');
});
