import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { closeBeanPage, dialogsClosed } from './support/beans';
import {
  answerAnalyticsRequests,
  DAY_SECONDS,
  FIRST_RUN_NOW,
  startDone,
  startWith,
  storedAnalytics,
  storedDisplayedUpdates,
  type AngularDevHooks,
} from './support/first-run-data';

/**
 * The dialogs the app opens on start: the question about analytics for an installation that
 * never answered it, then the welcome of a new installation with its steps, the reminder for those who said
 * no, and "What's new" after an update.
 */

const NOW_SECONDS = Math.floor(FIRST_RUN_NOW.getTime() / 1000);
/**
 * The days are counted in local time (moment); in Berlin the summer time ended within the last 30
 * days: 30 days back from now are 30 days and one hour on the clock.
 */
const DAYS_AGO = (days: number) => NOW_SECONDS - days * DAY_SECONDS - 3600;

// Once tracking is on, the analytics script cannot set its cookies on localhost.
test.use({
  allowedConsoleErrors: [/^There was an error setting cookie `_pk_/],
});

/** The analytics question that comes before the welcome of a new installation. */
async function answerQuestion(page: Page, answer: string): Promise<void> {
  await expect(
    page.getByRole('heading', { level: 1, name: 'Analytics & Tracking' }),
  ).toBeVisible();
  await page.getByRole('button', { name: answer, exact: true }).click();
}

function heading(page: Page, name: string) {
  return page.getByRole('heading', { level: 1, name, exact: true });
}

/** A step of "Set up": its position first, then its heading, which takes the focus. */
async function expectSetupStep(
  page: Page,
  step: number,
  title: string,
): Promise<void> {
  await expect(heading(page, title)).toBeFocused();
  await expect(
    page.getByText(`Step ${step} of 3`, { exact: true }),
  ).toBeVisible();
}

async function finishWelcome(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Set up' }).click();
  for (const title of ['First bean', 'First preparation', 'First grinder']) {
    await expect(heading(page, title)).toBeVisible();
    await page.getByRole('button', { name: 'Skip' }).click();
  }
}

function whatsNew(page: Page, version: string) {
  return page.getByRole('heading', {
    level: 1,
    name: `Version ${version}: What's new`,
  });
}

test.describe('welcome dialog', () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.install({ time: FIRST_RUN_NOW });
  });

  test('asks about analytics first, leads through set up and is not shown again', async ({
    page,
  }) => {
    await page.goto('/');

    await answerQuestion(page, "Don't activate");
    await expect(heading(page, 'Welcome!')).toBeFocused();
    // The answer is stored as soon as it is given.
    expect(await storedAnalytics(page)).toMatchObject({
      matomo_analytics: false,
      welcome_page_showed: false,
    });
    await expect(
      page.getByRole('button', { name: 'Load backup' }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Look around first' }),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Set up' }).click();
    await expectSetupStep(page, 1, 'First bean');
    await expect(page.getByRole('button', { name: 'Add bean' })).toBeVisible();
    await page.getByRole('button', { name: 'Skip' }).click();
    await expectSetupStep(page, 2, 'First preparation');
    // Back goes one step back.
    await page.getByRole('button', { name: 'Back' }).click();
    await expectSetupStep(page, 1, 'First bean');
    await page.getByRole('button', { name: 'Skip' }).click();
    await page.getByRole('button', { name: 'Skip' }).click();
    await expectSetupStep(page, 3, 'First grinder');
    await page.getByRole('button', { name: 'Skip' }).click();

    // A new installation sees what is new in this version, but no second analytics question.
    await expect(whatsNew(page, '8.8.0')).toBeVisible();
    expect(await storedAnalytics(page)).toMatchObject({
      matomo_analytics: false,
      welcome_page_showed: true,
    });
    await page.getByRole('button', { name: 'Understood' }).click();
    await dialogsClosed(page);
    expect(await storedDisplayedUpdates(page)).toEqual(['8.8.0']);

    await page.reload();
    await startDone(page);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('switches analytics on when the question is answered with yes', async ({
    page,
  }) => {
    await answerAnalyticsRequests(page);
    await page.goto('/');

    await answerQuestion(page, 'Activate');
    await expect(heading(page, 'Welcome!')).toBeVisible();
    const settings = await storedAnalytics(page);
    expect(settings?.matomo_analytics).toBe(true);
    // Switching tracking on gives the installation its analytics id.
    expect(settings?.matomo_analytics_id).toMatch(/^[0-9a-f-]{36}$/);

    await finishWelcome(page);
    await expect(whatsNew(page, '8.8.0')).toBeVisible();
  });

  test('closes for good when looking around first', async ({ page }) => {
    await page.goto('/');
    await answerQuestion(page, "Don't activate");

    await page.getByRole('button', { name: 'Look around first' }).click();

    await expect(whatsNew(page, '8.8.0')).toBeVisible();
    expect(await storedAnalytics(page)).toMatchObject({
      welcome_page_showed: true,
    });
  });

  test('offers the ways to restore under "Load backup" and goes back on close', async ({
    page,
  }) => {
    await page.goto('/');
    await answerQuestion(page, "Don't activate");

    await page.getByRole('button', { name: 'Load backup' }).click();
    await expect(
      page.getByRole('dialog', { name: 'Load backup' }),
    ).toBeVisible();
    // The content of an Ionic sheet is slotted outside its dialog role.
    await expect(
      page.getByRole('button', { name: /^Import from file/ }),
    ).toBeVisible();
    await expect(page.getByText('Export now')).toHaveCount(0);
    // A new installation has no automatic backup to offer.
    await expect(
      page.getByRole('button', { name: /^Restore automatic backup/ }),
    ).toHaveCount(0);

    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('dialog', { name: 'Load backup' })).toHaveCount(
      0,
    );
    await expect(heading(page, 'Welcome!')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Load backup' }),
    ).toBeFocused();
    expect(await storedAnalytics(page)).toMatchObject({
      welcome_page_showed: false,
    });
  });

  test('leads on to the next step once the bean form is closed', async ({
    page,
  }) => {
    await page.goto('/');
    await answerQuestion(page, "Don't activate");
    await page.getByRole('button', { name: 'Set up' }).click();

    await page.getByRole('button', { name: 'Add bean' }).click();
    const form = page.getByRole('dialog', { name: 'Add bean' });
    await expect(form).toBeVisible();
    // The welcome dialog stays where it was while the form is open.
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'First bean',
        includeHidden: true,
      }),
    ).toBeAttached();
    await closeBeanPage(page);

    await expectSetupStep(page, 2, 'First preparation');
  });
});

test.describe('analytics question', () => {
  test('asks an installation that never answered, and stores no', async ({
    page,
  }) => {
    await startWith(page, { settings: { matomo_analytics: undefined } });

    const dialog = page.getByRole('dialog', { name: 'Analytics & Tracking' });
    await expect(dialog).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Analytics & Tracking' }),
    ).toBeVisible();
    await page.getByRole('button', { name: "Don't activate" }).click();
    await dialogsClosed(page);

    const settings = await storedAnalytics(page);
    expect(settings?.matomo_analytics).toBe(false);
    expect(settings?.matomo_analytics_last_question).toBeGreaterThanOrEqual(
      NOW_SECONDS,
    );
  });

  test('stores yes', async ({ page }) => {
    await answerAnalyticsRequests(page);
    await startWith(page, { settings: { matomo_analytics: undefined } });

    await expect(
      page.getByRole('dialog', { name: 'Analytics & Tracking' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Activate', exact: true }).click();
    await dialogsClosed(page);

    const settings = await storedAnalytics(page);
    expect(settings?.matomo_analytics).toBe(true);
    expect(settings?.matomo_analytics_last_question).toBeGreaterThanOrEqual(
      NOW_SECONDS,
    );
  });

  test('is not asked once answered', async ({ page }) => {
    await startWith(page, { settings: { matomo_analytics: false } });
    await startDone(page);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});

test.describe('reminder to share analytics', () => {
  const ASKED_LONG_AGO = { matomo_analytics_last_question: 0 };
  const REMINDER = 'Your coffee journey';

  /**
   * The unix seconds `months` calendar months before now, in the time zone of the browser, which
   * counts them.
   */
  async function monthsAgo(page: Page, months: number): Promise<number> {
    return page.evaluate(
      ([now, back]) => {
        const date = new Date(now);
        date.setMonth(date.getMonth() - back);
        return Math.floor(date.getTime() / 1000);
      },
      [FIRST_RUN_NOW.getTime(), months],
    );
  }

  test('offers both answers alike and at once, and stores no', async ({
    page,
  }) => {
    await startWith(page, { beans: 20, settings: ASKED_LONG_AGO });

    await expect(page.getByRole('dialog', { name: REMINDER })).toBeVisible();
    const decline = page.getByRole('button', {
      name: "Don't activate",
      exact: true,
    });
    await expect(decline).toBeEnabled();
    await expect(
      page.getByRole('button', { name: 'Activate', exact: true }),
    ).toBeEnabled();
    await expect(
      page.getByText(
        'Change it any time under Profile › Privacy & connections.',
      ),
    ).toBeVisible();

    await decline.click();
    await dialogsClosed(page);
    const settings = await storedAnalytics(page);
    expect(settings?.matomo_analytics).toBe(false);
    expect(settings?.matomo_analytics_last_question).toBeGreaterThanOrEqual(
      NOW_SECONDS,
    );
  });

  test('names the beans and brews of the installation as a list', async ({
    page,
  }) => {
    await startWith(page, { brews: 100, settings: ASKED_LONG_AGO });

    await expect(page.getByRole('dialog', { name: REMINDER })).toBeVisible();
    // The content is slotted, outside the element with the role. Each tile is said as one text.
    const tiles = page.getByRole('listitem');
    await expect(tiles).toHaveCount(2);
    await expect(
      tiles.nth(0).getByText('1 Bean', { exact: true }),
    ).toBeAttached();
    await expect(
      tiles.nth(1).getByText('100 Brews', { exact: true }),
    ).toBeAttached();
  });

  test('switches analytics on right away', async ({ page }) => {
    await answerAnalyticsRequests(page);
    await startWith(page, { beans: 20, settings: ASKED_LONG_AGO });

    await expect(page.getByRole('dialog', { name: REMINDER })).toBeVisible();
    await page.getByRole('button', { name: 'Activate', exact: true }).click();
    await dialogsClosed(page);

    const settings = await storedAnalytics(page);
    expect(settings?.matomo_analytics).toBe(true);
    expect(settings?.matomo_analytics_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(settings?.matomo_analytics_last_question).toBeGreaterThanOrEqual(
      NOW_SECONDS,
    );
  });

  for (const { name, data, shown } of [
    {
      name: 'fewer than 20 beans and 100 brews',
      data: async () => ({ beans: 19, brews: 99, settings: ASKED_LONG_AGO }),
      shown: false,
    },
    {
      name: 'the last question 30 days ago',
      data: async () => ({
        beans: 20,
        settings: { matomo_analytics_last_question: DAYS_AGO(30) },
      }),
      shown: false,
    },
    {
      name: 'the last question a minute less than two months ago',
      data: async (page: Page) => ({
        beans: 20,
        settings: {
          matomo_analytics_last_question: (await monthsAgo(page, 2)) + 60,
        },
      }),
      shown: false,
    },
    {
      name: 'the last question two months ago',
      data: async (page: Page) => ({
        beans: 20,
        settings: { matomo_analytics_last_question: await monthsAgo(page, 2) },
      }),
      shown: true,
    },
    {
      name: 'analytics switched on',
      data: async () => ({
        beans: 20,
        settings: { ...ASKED_LONG_AGO, matomo_analytics: true },
      }),
      shown: false,
    },
  ]) {
    test(`is ${shown ? '' : 'not '}shown with ${name}`, async ({ page }) => {
      await answerAnalyticsRequests(page);
      await startWith(page, await data(page));
      if (shown) {
        await expect(
          page.getByRole('dialog', { name: REMINDER }),
        ).toBeVisible();
      } else {
        await startDone(page);
        await expect(page.getByRole('dialog')).toHaveCount(0);
      }
    });
  }
});

test.describe("what's new", () => {
  test('is shown once after an update', async ({ page }) => {
    await startWith(page, { displayedUpdateScreens: [] });

    await expect(whatsNew(page, '8.8.0')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Next' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Understood' }).click();
    await dialogsClosed(page);
    expect(await storedDisplayedUpdates(page)).toEqual(['8.8.0']);

    await page.reload();
    await startDone(page);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('leads through two versions one after the other', async ({ page }) => {
    await startWith(page);
    await startDone(page);

    // The app lists one version with news; a device that skipped updates sees several,
    // so the dialog is opened with two through Angular's development hooks.
    await page.evaluate(() => {
      const ng = (window as unknown as { ng: AngularDevHooks }).ng;
      const app = ng.getComponent(document.querySelector('app-root')!) as {
        uiUpdate: {
          __showUpdateScreen(versions: string[]): Promise<void>;
        };
      };
      void app.uiUpdate.__showUpdateScreen(['8.7.0', '8.8.0']);
    });

    await expect(whatsNew(page, '8.7.0')).toBeVisible();
    await expect(whatsNew(page, '8.8.0')).toHaveCount(0);
    await expect(
      page.getByRole('listitem').filter({
        hasText: 'Added water volume and volume flow tracking',
      }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Understood' })).toHaveCount(
      0,
    );
    await page.getByRole('button', { name: 'Next' }).click();

    await expect(whatsNew(page, '8.8.0')).toBeVisible();
    await expect(whatsNew(page, '8.7.0')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Next' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Understood' }).click();
    await dialogsClosed(page);
  });
});
