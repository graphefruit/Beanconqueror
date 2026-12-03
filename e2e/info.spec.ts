import type { AppLauncherPlugin } from '@capacitor/app-launcher';
import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import {
  answerAnalyticsRequests,
  startDone,
  startWith,
} from './support/first-run-data';
import type { NativeBoundary } from './support/native';
import { openFromProfile } from './support/profile';

/** The info pages of the profile: legal texts, about, contact, licences and logs. */

// Once tracking is on, the analytics script cannot set its cookies on localhost.
test.use({
  allowedConsoleErrors: [/^There was an error setting cookie `_pk_/],
});

const PAGES = [
  {
    entry: 'Impressum',
    url: /\/home\/profile\/info\/impressum$/,
    heading: 'Legal disclosure in accordance with §5 TMG',
  },
  {
    entry: 'Privacy',
    url: /\/home\/profile\/info\/privacy$/,
    heading: 'Privacy Policy of beanconqueror.com',
  },
  {
    entry: 'Terms & Conditions',
    url: /\/home\/profile\/info\/terms$/,
    heading: 'Terms & Conditions',
  },
  {
    entry: 'Cookies',
    url: /\/home\/profile\/info\/cookie$/,
    heading: 'Cookie Policy of beanconqueror.com',
  },
  { entry: 'About us', url: /\/home\/profile\/info\/about$/ },
  { entry: 'Contact', url: /\/home\/profile\/info\/contact$/ },
  {
    entry: 'OSS Licenses',
    url: /\/home\/profile\/info\/licences$/,
    heading: 'Ionic Framework',
  },
  { entry: 'Logs', url: /\/home\/profile\/info\/logs$/ },
] as const;

function infoLinks(page: Page) {
  return page
    .locator('app-settings-group-page:not(.ion-page-hidden) app-info-links')
    .getByRole('link');
}

async function openInfo(page: Page): Promise<void> {
  await openFromProfile(page, 'Info & help');
  await expect(page).toHaveURL(/\/home\/profile\/settings\/info$/);
  await expect(
    page.getByRole('banner').getByText('Info & help', { exact: true }),
  ).toBeVisible();
}

async function openInfoPage(page: Page, entry: string): Promise<void> {
  await infoLinks(page)
    .and(page.getByRole('link', { name: entry, exact: true }))
    .click();
  await expect(
    page.getByRole('banner').getByText(entry, { exact: true }),
  ).toBeVisible();
}

async function startAtInfo(page: Page): Promise<void> {
  await startWith(page);
  await startDone(page);
  await openInfo(page);
}

/** Records the web pages the app hands to the system browser. */
async function recordOpenedUrls(native: NativeBoundary): Promise<string[]> {
  const opened: string[] = [];
  await native.mockCapacitor<AppLauncherPlugin>('AppLauncher', {
    openUrl: ({ url }) => {
      opened.push(url);
      return { completed: true };
    },
  });
  return opened;
}

test('the info page lists the legal texts, about, contact, licences and logs', async ({
  page,
}) => {
  await startAtInfo(page);
  const links = infoLinks(page);
  await expect(links).toHaveCount(PAGES.length);
  for (const [index, { entry }] of PAGES.entries()) {
    await expect(links.nth(index)).toHaveAccessibleName(entry);
  }
});

for (const { entry, url, ...rest } of PAGES) {
  test(`${entry} opens from the info page and leads back`, async ({ page }) => {
    await startAtInfo(page);
    await openInfoPage(page, entry);
    await expect(page).toHaveURL(url);
    if ('heading' in rest) {
      await expect(
        page.getByRole('heading', { name: rest.heading }).first(),
      ).toBeVisible();
    }
    await page
      .getByRole('banner')
      .filter({ hasText: entry })
      .getByRole('button', { name: 'back' })
      .click();
    await expect(page).toHaveURL(/\/home\/profile\/settings\/info$/);
  });
}

test('about names no version in the browser and no analytics id while analytics is off', async ({
  page,
}) => {
  await startAtInfo(page);
  await openInfoPage(page, 'About us');
  const content = page.locator('about ion-content');
  await expect(
    content.getByText('GNU General Public License v3.0'),
  ).toBeVisible();
  await expect(content.getByText('No Version Available')).toBeVisible();
  await expect(content.getByText(/Analytics id/)).toHaveCount(0);
});

test('about names the analytics id while analytics is on', async ({ page }) => {
  await answerAnalyticsRequests(page);
  await startWith(page, {
    settings: {
      matomo_analytics: true,
      matomo_analytics_id: 'analytics-id-for-tests',
    },
  });
  await startDone(page);
  await openInfo(page);
  await openInfoPage(page, 'About us');
  await expect(
    page
      .locator('about ion-content')
      .getByText(
        'analytics-id-for-tests - Analytics id is not linked to personal data; no personal identification possible.',
      ),
  ).toBeVisible();
});

test('contact opens the website and GitHub in the browser', async ({
  page,
  native,
}) => {
  const opened = await recordOpenedUrls(native);
  await startAtInfo(page);
  await openInfoPage(page, 'Contact');
  const content = page.locator('contact ion-content');
  await expect(
    content.getByText('Suggestions, questions, bugs or requests?'),
  ).toBeVisible();

  await content.getByRole('button', { name: 'Website' }).click();
  await expect.poll(() => opened).toEqual(['https://beanconqueror.com']);
  await content.getByRole('button', { name: 'Github' }).click();
  await expect
    .poll(() => opened)
    .toEqual([
      'https://beanconqueror.com',
      'https://github.com/graphefruit/Beanconqueror',
    ]);
});

test('a licence opens its text and its project page', async ({
  page,
  native,
}) => {
  const opened = await recordOpenedUrls(native);
  await startAtInfo(page);
  await openInfoPage(page, 'OSS Licenses');
  const content = page.locator('licences ion-content');
  const first = content.locator('ion-card').first();
  const text = first.getByText('Copyright 2015-present Drifty Co.');

  await expect(
    first.getByRole('heading', { level: 2, name: 'Ionic Framework' }),
  ).toBeVisible();
  await expect(text).toHaveCount(0);
  await first.getByRole('button', { name: 'More information' }).click();
  await expect(text).toBeVisible();
  // Only the licence tapped opens.
  await expect(content.getByText(/^Copyright/)).toHaveCount(1);
  await first.getByRole('button', { name: 'More information' }).click();
  await expect(text).toHaveCount(0);

  await first.getByRole('button', { name: 'Ionic Framework' }).click();
  await expect.poll(() => opened).toEqual(['https://ionicframework.com/']);
  await expect(page).toHaveURL(/\/home\/profile\/info\/licences$/);
});
