import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { startWithSkippedFirstRun } from './support/first-run';
import { openFromProfile, profileHub, showProfileHub } from './support/profile';
import { mainTabName } from './support/texts';

/**
 * Profile › Fields chooses the fields a brew and a bean record. It is an
 * entry of the profile of its own; the lists of beans and brews have no gear
 * to it. The way from the beans (Profile › Beans › Bean fields) opens the page
 * at the fields of a bean.
 */

function tab(page: Page, name: string) {
  return page.getByRole('tab', { name: mainTabName(name) });
}

test.beforeEach(async ({ page }) => {
  await startWithSkippedFirstRun(page);
});

for (const list of ['Beans', 'Brews']) {
  test(`${list} has no gear to the fields`, async ({ page }) => {
    await tab(page, list).click();
    await expect(
      page.getByRole('banner').getByRole('link', { name: 'Fields' }),
    ).toHaveCount(0);
  });
}

test('the entry Fields of the profile opens the fields by keyboard and leads back', async ({
  page,
}) => {
  await showProfileHub(page);
  const entry = profileHub(page).getByRole('button', { name: /^Fields / });
  await expect(entry).toHaveAccessibleName(
    'Fields What a brew and a bean record',
  );

  // Opened by keyboard, as screen reader users do.
  await entry.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/home\/profile\/fields$/);
  const banner = page.getByRole('banner').filter({ hasText: 'Fields' });
  await expect(banner.getByText('Fields', { exact: true })).toBeVisible();
  await expect(tab(page, 'Profile')).toHaveAttribute('aria-selected', 'true');

  await banner.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page).toHaveURL(/\/home\/profile$/);
});

test('the way from the beans opens the fields at those of a bean, with focus there', async ({
  page,
}) => {
  await openFromProfile(page, 'Bean fields');
  await expect(page).toHaveURL(/\/home\/profile\/fields\?focus=fields\.beans$/);

  const beanForm = page.getByRole('button', { name: /^In the form/ });
  await expect(beanForm).toBeFocused();
  await expect(beanForm).toBeInViewport();
});
