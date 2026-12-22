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
 * The dialogs the app opens on start: the welcome steps of a new installation, the question
 * about analytics for an installation that never answered it, the reminder for those who said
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

/** The step of the welcome dialog being shown; only it is in the accessibility tree. */
function welcomeStep(page: Page, step: number) {
  return page.getByRole('group', { name: `Step ${step} of 5` });
}

async function expectWelcomeStep(
  page: Page,
  step: number,
  title: string,
  heading: string,
): Promise<void> {
  await expect(
    page.getByRole('heading', { level: 1, name: title, exact: true }),
  ).toBeVisible();
  const group = welcomeStep(page, step);
  await expect(group).toBeVisible();
  await expect(
    group.getByRole('heading', {
      level: 2,
      name: `Step ${step} of 5, ${heading}`,
    }),
  ).toBeFocused();
  for (const other of [1, 2, 3, 4, 5].filter((s) => s !== step)) {
    await expect(welcomeStep(page, other)).toHaveCount(0);
  }
}

async function finishWelcome(page: Page): Promise<void> {
  for (const step of [2, 3, 4]) {
    await welcomeStep(page, step).getByRole('button', { name: 'Skip' }).click();
  }
  await welcomeStep(page, 5).getByRole('button', { name: 'Next' }).click();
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

  test('leads through five steps and is not shown again', async ({ page }) => {
    await page.goto('/');

    await expect(
      page.getByRole('heading', { level: 1, name: 'Welcome!', exact: true }),
    ).toBeVisible();
    const first = welcomeStep(page, 1);
    await expect(
      first.getByRole('heading', {
        level: 2,
        name: 'Step 1 of 5, Analytics & Tracking',
      }),
    ).toBeVisible();
    await expect(
      first.getByRole('button', { name: 'Activate', exact: true }),
    ).toBeVisible();
    await first.getByRole('button', { name: "Don't activate" }).click();

    await expectWelcomeStep(page, 2, 'First bean', 'Bean');
    await expect(
      welcomeStep(page, 2).getByRole('button', { name: 'Add bean' }),
    ).toBeVisible();
    await welcomeStep(page, 2).getByRole('button', { name: 'Skip' }).click();

    await expectWelcomeStep(page, 3, 'Add preparation', 'Preparation');
    await welcomeStep(page, 3).getByRole('button', { name: 'Skip' }).click();

    await expectWelcomeStep(page, 4, 'First Grinder', 'Grinder');
    await welcomeStep(page, 4).getByRole('button', { name: 'Skip' }).click();

    await expectWelcomeStep(
      page,
      5,
      'Now we can get brewing!',
      'Now we can get brewing!',
    );
    // The analytics answer is stored as soon as it is given.
    expect(await storedAnalytics(page)).toMatchObject({
      matomo_analytics: false,
      welcome_page_showed: false,
    });
    await welcomeStep(page, 5).getByRole('button', { name: 'Next' }).click();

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

  test('switches analytics on when the first step is answered with yes', async ({
    page,
  }) => {
    await answerAnalyticsRequests(page);
    await page.goto('/');

    await welcomeStep(page, 1)
      .getByRole('button', { name: 'Activate', exact: true })
      .click();
    await expectWelcomeStep(page, 2, 'First bean', 'Bean');
    const settings = await storedAnalytics(page);
    expect(settings?.matomo_analytics).toBe(true);
    // Switching tracking on gives the installation its analytics id.
    expect(settings?.matomo_analytics_id).toMatch(/^[0-9a-f-]{36}$/);

    await finishWelcome(page);
    await expect(whatsNew(page, '8.8.0')).toBeVisible();
  });

  test('leads on to the next step once the bean form is closed', async ({
    page,
  }) => {
    await page.goto('/');
    await welcomeStep(page, 1)
      .getByRole('button', { name: "Don't activate" })
      .click();

    await welcomeStep(page, 2)
      .getByRole('button', { name: 'Add bean' })
      .click();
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

    await expectWelcomeStep(page, 3, 'Add preparation', 'Preparation');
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
