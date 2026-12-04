import type { Locator, Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { showTab } from '../support/beans';
import { startWithSkippedFirstRun } from '../support/first-run';
import { openFromProfile } from '../support/profile';

/** The screens of the bean parameters, for `pnpm e2e:screens` (see playwright.screens.config.ts). */

type IonContent = HTMLElement & {
  getScrollElement(): Promise<HTMLElement>;
};

const shot = (page: Page, name: string) =>
  expect(page).toHaveScreenshot(`${name}.png`);

/** The scrolling content of the parameter page on screen. */
function content(page: Page): Locator {
  return page
    .locator('ion-content')
    .filter({ has: page.getByRole('checkbox') })
    .filter({ visible: true });
}

async function scrollTo(page: Page, top: number): Promise<void> {
  await content(page).evaluate(async (element: IonContent, to) => {
    const scroller = await element.getScrollElement();
    scroller.scrollTop = to;
  }, top);
}

/** The whole tab, a screen at a time from the top. */
async function shotsWhileScrolling(page: Page, name: string): Promise<void> {
  const { screen, height } = await content(page).evaluate(
    async (element: IonContent) => {
      const scroller = await element.getScrollElement();
      return { screen: scroller.clientHeight, height: scroller.scrollHeight };
    },
  );
  const screens = Math.ceil(height / screen);
  for (let index = 0; index < screens; index++) {
    await scrollTo(page, index * screen);
    await shot(page, `${name}-${index + 1}`);
  }
  await scrollTo(page, 0);
}

async function parameterTabs(page: Page, name: string): Promise<void> {
  await expect(page.getByRole('checkbox').first()).toBeVisible();
  await shotsWhileScrolling(page, `${name}-general`);
  await showTab(page.getByRole('tab', { name: 'Variety information' }));
  await shot(page, `${name}-variety-off`);
  await page
    .getByRole('checkbox', { name: /^Enable variety information/ })
    .click();
  await expect(page.getByRole('checkbox', { name: /^Country/ })).toBeVisible();
  await shotsWhileScrolling(page, `${name}-variety-on`);
}

test('bean parameter pages', async ({ page }) => {
  test.setTimeout(300_000);
  await startWithSkippedFirstRun(page);
  await openFromProfile(page, 'Bean fields');
  await expect(page).toHaveURL(/\/home\/profile\/bean-parameter$/);
  await shot(page, 'hub');

  await page.getByRole('button', { name: 'Manage parameters' }).click();
  await expect(page).toHaveURL(/\/bean-parameter\/manage$/);
  await parameterTabs(page, 'manage');

  await page
    .getByRole('banner')
    .getByRole('button', { name: 'Back', exact: true })
    .click();
  await expect(page).toHaveURL(/\/home\/profile\/bean-parameter$/);
  await page.getByRole('button', { name: 'List view parameters' }).click();
  await expect(page).toHaveURL(/\/bean-parameter\/listview$/);
  await parameterTabs(page, 'listview');
});
