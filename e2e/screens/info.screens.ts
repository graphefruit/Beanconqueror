import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import {
  FIRST_RUN_NOW,
  startDone,
  startWith,
  type AngularDevHooks,
} from '../support/first-run-data';
import { openFromProfile } from '../support/profile';

/**
 * The screens of the info pages, the calculations and the dialogs on start, for
 * `pnpm e2e:screens` (see playwright.screens.config.ts).
 */

const shot = (page: Page, name: string) =>
  expect(page).toHaveScreenshot(`${name}.png`);

async function back(page: Page, title: string): Promise<void> {
  await page
    .getByRole('banner')
    .filter({ hasText: title })
    .getByRole('button', { name: 'Back', exact: true })
    .click();
}

test('info pages', async ({ page }) => {
  await startWith(page);
  await startDone(page);
  await openFromProfile(page, 'Info & help');
  await expect(page.getByRole('button', { name: /^Logs/ })).toBeVisible();
  await shot(page, 'info');

  for (const [link, entry, name] of [
    ['Impressum', 'Impressum', 'impressum'],
    ['Privacy policy', 'Privacy policy', 'privacy'],
    ['Terms & Conditions', 'Terms & Conditions', 'terms'],
    ['Cookies', 'Cookies', 'cookie'],
    ['About BeanConqueror', 'About BeanConqueror', 'about'],
    ['Support & contact', 'Support & contact', 'contact'],
    ['Open source licences', 'Open source licences', 'licences'],
  ] as const) {
    await page
      .locator('app-settings-group-page:not(.ion-page-hidden) app-info-help')
      .getByRole('button', { name: link, exact: true })
      .click();
    await expect(
      page.getByRole('banner').getByText(entry, { exact: true }),
    ).toBeVisible();
    await shot(page, name);
    if (name === 'licences') {
      await page
        .getByRole('button', { name: 'Licence text of Ionic Framework' })
        .click();
      await expect(
        page.getByText('Copyright 2015-present Drifty Co.'),
      ).toBeVisible();
      await shot(page, 'licences-open');
    }
    await back(page, entry);
    await expect(page).toHaveURL(/\/home\/profile\/info$/);
  }
});

test('calculations', async ({ page }) => {
  await startWith(page);
  await startDone(page);
  await openFromProfile(page, 'Calculations');
  await expect(page.getByRole('button', { name: /^Brew Ratio/ })).toBeVisible();
  await shot(page, 'calculations');

  await page.getByRole('button', { name: /^Brew Ratio/ }).click();
  const ratio = page.getByRole('status');
  await expect(ratio).toContainText('–');
  await shot(page, 'brew-ratio-empty');
  await page
    .getByRole('textbox', { name: 'Ground coffee weight, grams' })
    .fill('15');
  const water = page.getByRole('textbox', {
    name: 'Water / espresso weight, grams',
  });
  await water.fill('250');
  await expect(ratio).toContainText('1:16.7');
  await water.blur();
  await shot(page, 'brew-ratio');

  await page.goBack();
  await page.getByRole('button', { name: /^Water Hardness/ }).click();
  const hardness = page
    .getByRole('status')
    .filter({ hasText: 'Total Hardness' });
  await expect(hardness).toContainText('–');
  await shot(page, 'water-hardness-empty');
  await page
    .getByRole('textbox', { name: 'Calcium, milligrams per litre' })
    .fill('23');
  const magnesium = page.getByRole('textbox', {
    name: 'Magnesium, milligrams per litre',
  });
  await magnesium.fill('23');
  await expect(hardness).toContainText('8.5 °dH');
  await magnesium.blur();
  await shot(page, 'water-hardness');
});

test('welcome dialog', async ({ page }) => {
  await page.clock.install({ time: FIRST_RUN_NOW });
  await page.goto('/');
  const step = (n: number) =>
    page.getByRole('group', { name: `Step ${n} of 5` });

  await expect(step(1)).toBeVisible();
  await shot(page, 'welcome-1');
  await step(1).getByRole('button', { name: "Don't activate" }).click();
  for (const n of [2, 3, 4]) {
    await expect(step(n)).toBeVisible();
    await shot(page, `welcome-${n}`);
    await step(n).getByRole('button', { name: 'Skip' }).click();
  }
  await expect(step(5)).toBeVisible();
  await shot(page, 'welcome-5');
  await step(5).getByRole('button', { name: 'Next' }).click();

  await expect(
    page.getByRole('heading', { name: "Version 8.8.0: What's new" }),
  ).toBeVisible();
  await shot(page, 'whats-new');
});

test('analytics question', async ({ page }) => {
  await startWith(page, { settings: { matomo_analytics: undefined } });
  await expect(
    page.getByRole('dialog', { name: 'Analytics & Tracking' }),
  ).toBeVisible();
  await shot(page, 'analytics-question');
});

test('reminder to share analytics', async ({ page }) => {
  await startWith(page, {
    beans: 20,
    settings: { matomo_analytics_last_question: 0 },
  });
  const decline = page.getByRole('button', { name: /^Don't activate/ });
  await expect(decline).toBeVisible();
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 500);
  const label = page.locator('ion-button', { hasText: /^Don't activate/ });
  const text = await label.textContent();
  const left = Number(/-\s*(\d+)/.exec(text ?? '')?.[1] ?? 0);
  // The picture shows the last second of the countdown, whatever second the clock stopped at.
  await page.clock.runFor((left - 1) * 1000);
  await expect(label).toHaveText(/-\s*1$/);
  await shot(page, 'reminder-counting');
  await page.clock.runFor(1000);
  await expect(decline).toBeEnabled();
  await shot(page, 'reminder');
});

test("what's new with two versions", async ({ page }) => {
  await startWith(page);
  await startDone(page);
  await page.evaluate(() => {
    const ng = (window as unknown as { ng: AngularDevHooks }).ng;
    const app = ng.getComponent(document.querySelector('app-root')!) as {
      uiUpdate: { __showUpdateScreen(versions: string[]): Promise<void> };
    };
    void app.uiUpdate.__showUpdateScreen(['8.7.0', '8.8.0']);
  });
  await expect(
    page.getByRole('heading', { name: "Version 8.7.0: What's new" }),
  ).toBeVisible();
  await shot(page, 'whats-new-first-of-two');
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(
    page.getByRole('heading', { name: "Version 8.8.0: What's new" }),
  ).toBeVisible();
  await shot(page, 'whats-new-second-of-two');
});
