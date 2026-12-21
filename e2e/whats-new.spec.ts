import type { AppLauncherPlugin } from '@capacitor/app-launcher';
import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { dialogsClosed } from './support/beans';
import {
  startDone,
  startWith,
  storedWhatsNewSeen,
} from './support/first-run-data';
import { infoHelp, whatsNewPage } from './support/info';
import { openFromProfile } from './support/profile';

/**
 * "What's new" once after an update, with every version missed since the one seen last, and in
 * Info & help. The web build counts as version 8.8.0; the news are the texts of the app.
 */

const MOVE_2 =
  'Added support for the Profitec Move 2.0 machine, including brew by weight';
const WATER_VOLUME = 'Added water volume and volume flow tracking';

function whatsNewDialog(page: Page) {
  return page.getByRole('dialog');
}

test('is shown once after an update, the version open', async ({ page }) => {
  // The screens of the app before 8.8 recorded 8.7 as seen.
  await startWith(page, { displayedUpdateScreens: ['8.7.0'] });
  const dialog = whatsNewDialog(page);

  await expect(
    dialog.getByRole('heading', { level: 1, name: "What's new" }),
  ).toBeFocused();
  await expect(dialog.getByText('Version 8.8', { exact: true })).toHaveCount(2);
  await expect(
    dialog.getByRole('button', { name: 'Version 8.8', exact: true }),
  ).toHaveAttribute('aria-expanded', 'true');
  await expect(
    dialog.getByRole('listitem').filter({ hasText: MOVE_2 }),
  ).toBeVisible();
  await expect(
    dialog.getByRole('button', { name: /^Version 8\.7/ }),
  ).toHaveCount(0);
  // No data update ran at this start, so nothing was backed up for it.
  await expect(dialog.getByText('Backed up before the update')).toHaveCount(0);

  await dialog.getByRole('button', { name: 'Understood' }).click();
  await dialogsClosed(page);
  await expect.poll(() => storedWhatsNewSeen(page)).toBe('8.8.0');

  await page.reload();
  await startDone(page);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('lists every version missed, the older ones closed', async ({ page }) => {
  // Nothing was ever recorded as seen.
  await startWith(page, { displayedUpdateScreens: [] });
  const dialog = whatsNewDialog(page);
  const older = dialog.getByRole('button', { name: /^Version 8\.7/ });

  await expect(
    dialog.getByRole('heading', { level: 2, name: /^Version 8\.8/ }),
  ).toBeVisible();
  await expect(older).toHaveAccessibleName('Version 8.7, 10 topics');
  await expect(older).toHaveAttribute('aria-expanded', 'false');
  await expect(
    dialog.getByRole('listitem').filter({ hasText: WATER_VOLUME }),
  ).toHaveCount(0);

  await older.click();
  await expect(older).toHaveAttribute('aria-expanded', 'true');
  await expect(older).toBeFocused();
  await expect(
    dialog.getByRole('listitem').filter({ hasText: WATER_VOLUME }),
  ).toBeVisible();

  // Closing with the cross counts as seen as well.
  await dialog.getByRole('button', { name: 'Close' }).click();
  await dialogsClosed(page);
  await expect.poll(() => storedWhatsNewSeen(page)).toBe('8.8.0');
});

test('stays in Info & help and leads to every version on the website', async ({
  page,
  native,
}) => {
  const opened: string[] = [];
  await native.mockCapacitor<AppLauncherPlugin>('AppLauncher', {
    openUrl: ({ url }) => {
      opened.push(url);
      return { completed: true };
    },
  });
  await startWith(page);
  await startDone(page);
  await openFromProfile(page, 'Info & help');
  await infoHelp(page)
    .getByRole('button', { name: "What's new Version 8.8", exact: true })
    .click();
  const content = whatsNewPage(page);

  await expect(
    content.getByRole('button', { name: 'Version 8.8', exact: true }),
  ).toHaveAttribute('aria-expanded', 'true');
  await expect(
    content.getByRole('button', { name: 'Version 8.7, 10 topics' }),
  ).toHaveAttribute('aria-expanded', 'false');

  await content
    .getByRole('link', { name: 'All versions (opens the website)' })
    .click();
  await expect
    .poll(() => opened)
    .toEqual(['https://beanconqueror.com/changelog/']);
  // Seen in Info & help changes nothing at the next start.
  expect(await storedWhatsNewSeen(page)).toBe('');
});
