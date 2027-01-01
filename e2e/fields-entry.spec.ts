import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { startWithSkippedFirstRun } from './support/first-run';
import {
  createPreparationDataSet,
  PREPARATIONS,
  startAppWith,
} from './support/preparations';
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

test('the fields list the template first, then the methods by whose fields they have', async ({
  page,
}) => {
  await startAppWith(page, createPreparationDataSet());
  await openFromProfile(page, 'Brew fields');

  await expect(page.getByRole('heading').filter({ visible: true })).toHaveText([
    'Fields',
    'Brew',
    /^As the template\s+2$/,
    /^Own fields\s+1$/,
    'Bean',
  ]);
  await expect(
    page.getByRole('button', { name: /^Template / }),
  ).toHaveAccessibleName(/^Template \d+ of 25 in the form · /);
  for (const [name, heading] of [
    [PREPARATIONS.v60, PREPARATIONS.v60],
    ['Template', 'Template'],
  ]) {
    await page.getByRole('button', { name: new RegExp(`^${name} `) }).click();
    await expect(
      page.getByRole('heading', { name: heading, exact: true, level: 2 }),
    ).toBeVisible();
    await expect(
      page.getByRole('radio', { name: 'Form', exact: true }),
    ).toBeChecked();
    await page
      .getByRole('button', { name: 'Back', exact: true })
      .last()
      .click();
    await expect(page).toHaveURL(/\/home\/profile\/fields$/);
  }
});
