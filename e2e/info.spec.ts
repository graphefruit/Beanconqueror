import type { AppLauncherPlugin } from '@capacitor/app-launcher';
import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import {
  answerAnalyticsRequests,
  startDone,
  startWith,
} from './support/first-run-data';
import { infoHelp, logPage } from './support/info';
import type { NativeBoundary } from './support/native';
import { openFromProfile } from './support/profile';
import { readStoredValue } from './support/stored-values';

/** Info & help in the profile: support, logs, about and the legal texts. */

// Once tracking is on, the analytics script cannot set its cookies on localhost.
test.use({
  allowedConsoleErrors: [/^There was an error setting cookie `_pk_/],
});

/** The pages in the order the info page lists them; `link` names the entry. */
const PAGES = [
  {
    link: 'Support & contact',
    title: 'Support & contact',
    url: /\/home\/profile\/info\/contact$/,
  },
  {
    link: 'Logs Bluetooth log file off',
    title: 'Logs',
    url: /\/home\/profile\/info\/logs$/,
  },
  {
    link: 'About BeanConqueror',
    title: 'About BeanConqueror',
    url: /\/home\/profile\/info\/about$/,
  },
  {
    link: "What's new Version 8.8",
    title: "What's new",
    url: /\/home\/profile\/info\/whats-new$/,
    heading: 'Version 8.8',
  },
  {
    link: 'Impressum',
    title: 'Impressum',
    url: /\/home\/profile\/info\/impressum$/,
    heading: 'Legal disclosure in accordance with §5 TMG',
  },
  {
    link: 'Privacy policy',
    title: 'Privacy policy',
    url: /\/home\/profile\/info\/privacy$/,
    heading: 'Privacy Policy of beanconqueror.com',
  },
  {
    link: 'Terms & Conditions',
    title: 'Terms & Conditions',
    url: /\/home\/profile\/info\/terms$/,
    heading: 'Terms & Conditions',
  },
  {
    link: 'Cookies',
    title: 'Cookies',
    url: /\/home\/profile\/info\/cookie$/,
    heading: 'Cookie Policy of beanconqueror.com',
  },
  {
    link: 'Open source licences',
    title: 'Open source licences',
    url: /\/home\/profile\/info\/licences$/,
    heading: 'Ionic Framework',
  },
] as const;

/** The rows that open a page; "Share logs …" is the one action among them. */
function infoLinks(page: Page) {
  return infoHelp(page).getByRole('button', { name: /^(?!Share logs)/ });
}

async function openInfo(page: Page): Promise<void> {
  await openFromProfile(page, 'Info & help');
  await expect(page).toHaveURL(/\/home\/profile\/settings\/info$/);
  await expect(
    page.getByRole('banner').getByText('Info & help', { exact: true }),
  ).toBeVisible();
}

async function openInfoPage(
  page: Page,
  link: string,
  title: string = link,
): Promise<void> {
  await infoLinks(page)
    .and(page.getByRole('button', { name: link, exact: true }))
    .click();
  await expect(
    page.getByRole('banner').getByText(title, { exact: true }),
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

test('the info page groups help, the app and the legal texts', async ({
  page,
}) => {
  await startAtInfo(page);
  const content = infoHelp(page);
  await expect(content.getByRole('heading', { level: 2 })).toHaveText([
    'Help',
    'App',
    'Legal',
  ]);
  const links = infoLinks(page);
  await expect(links).toHaveCount(PAGES.length);
  for (const [index, { link }] of PAGES.entries()) {
    await expect(links.nth(index)).toHaveAccessibleName(link);
  }
  await expect(
    content.getByRole('button', { name: /^Share logs …/ }),
  ).toBeVisible();
});

for (const { link, title, url, ...rest } of PAGES) {
  test(`${title} opens from the info page and leads back`, async ({ page }) => {
    await startAtInfo(page);
    await openInfoPage(page, link, title);
    await expect(page).toHaveURL(url);
    if ('heading' in rest) {
      await expect(
        page.getByRole('heading', { name: rest.heading }).first(),
      ).toBeVisible();
    }
    await page
      .getByRole('banner')
      .filter({ hasText: title })
      .getByRole('button', { name: 'Back', exact: true })
      .click();
    await expect(page).toHaveURL(/\/home\/profile\/settings\/info$/);
  });
}

test('about names no version in the browser and no analytics id while analytics is off', async ({
  page,
}) => {
  await startAtInfo(page);
  await openInfoPage(page, 'About BeanConqueror');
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
  await openInfoPage(page, 'About BeanConqueror');
  await expect(
    page
      .locator('about ion-content')
      .getByText(
        'analytics-id-for-tests - Analytics id is not linked to personal data; no personal identification possible.',
      ),
  ).toBeVisible();
});

test('contact opens Discord, the website and GitHub in the browser', async ({
  page,
  native,
}) => {
  const opened = await recordOpenedUrls(native);
  await startAtInfo(page);
  await openInfoPage(page, 'Support & contact');
  const content = page.locator('contact ion-content');
  await expect(
    content.getByRole('button', { name: /^Share logs …/ }),
  ).toBeVisible();

  await content.getByRole('button', { name: /^Discord/ }).click();
  await expect.poll(() => opened).toEqual(['https://discord.gg/vDzA5dZjG8']);
  await content.getByRole('button', { name: 'Help on the website' }).click();
  await content.getByRole('button', { name: 'Report a bug on GitHub' }).click();
  await expect
    .poll(() => opened)
    .toEqual([
      'https://discord.gg/vDzA5dZjG8',
      'https://beanconqueror.com',
      'https://github.com/graphefruit/Beanconqueror/issues',
    ]);
});

test('a licence opens its text and its project page', async ({
  page,
  native,
}) => {
  const opened = await recordOpenedUrls(native);
  await startAtInfo(page);
  await openInfoPage(page, 'Open source licences');
  const content = page.locator('licences ion-content');
  const first = content.locator('app-section-card').first();
  const text = first.getByText('Copyright 2015-present Drifty Co.');
  const toggle = first.getByRole('button', {
    name: 'Licence text of Ionic Framework',
  });

  await expect(
    first.getByRole('heading', { level: 2, name: 'Ionic Framework' }),
  ).toBeVisible();
  await expect(text).toHaveCount(0);
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(text).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  // Only the licence tapped opens.
  await expect(content.getByText(/^Copyright/)).toHaveCount(1);
  await toggle.click();
  await expect(text).toHaveCount(0);

  await first
    .getByRole('button', { name: 'Website of Ionic Framework' })
    .click();
  await expect.poll(() => opened).toEqual(['https://ionicframework.com/']);
  await expect(page).toHaveURL(/\/home\/profile\/info\/licences$/);
});

test('the log page switches the one Bluetooth log, and the info page says it is on', async ({
  page,
}) => {
  await startAtInfo(page);
  await openInfoPage(page, 'Logs Bluetooth log file off', 'Logs');
  const log = logPage(page).getByRole('switch', {
    name: /^Bluetooth log file active/,
  });
  await expect(logPage(page).getByRole('switch')).toHaveCount(1);

  await log.click();
  await expect(log).toBeChecked();
  await expect
    .poll(
      async () =>
        (
          await readStoredValue<{ bluetooth_log: boolean }[]>(page, 'SETTINGS')
        )?.[0].bluetooth_log,
    )
    .toBe(true);

  await page
    .getByRole('banner')
    .filter({ hasText: 'Logs' })
    .getByRole('button', { name: 'Back', exact: true })
    .click();
  await expect(
    infoLinks(page).and(
      page.getByRole('button', { name: 'Logs Bluetooth log file on' }),
    ),
  ).toBeVisible();
});
