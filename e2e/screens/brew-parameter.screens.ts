import type { Locator, Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { dialogsClosed, showTab } from '../support/beans';
import { startWithSkippedFirstRun } from '../support/first-run';
import {
  preparationAction,
  PREPARATIONS,
  startWithPreparations,
} from '../support/preparations';
import { openFromProfile } from '../support/profile';

/**
 * The screens of the brew parameters and of the custom parameters of a
 * method, which share their tabs, for `pnpm e2e:screens` (see
 * playwright.screens.config.ts).
 */

type IonContent = HTMLElement & {
  getScrollElement(): Promise<HTMLElement>;
};

const shot = (page: Page, name: string) =>
  expect(page).toHaveScreenshot(`${name}.png`);

async function scrollTo(content: Locator, top: number): Promise<void> {
  await content.evaluate(async (element: IonContent, to) => {
    const scroller = await element.getScrollElement();
    scroller.scrollTop = to;
  }, top);
}

/** The whole of `content`, a screen at a time from the top. */
async function shotsWhileScrolling(
  page: Page,
  content: Locator,
  name: string,
): Promise<void> {
  const { screen, height } = await content.evaluate(
    async (element: IonContent) => {
      const scroller = await element.getScrollElement();
      return { screen: scroller.clientHeight, height: scroller.scrollHeight };
    },
  );
  const screens = Math.ceil(height / screen);
  for (let index = 0; index < screens; index++) {
    await scrollTo(content, index * screen);
    await shot(page, `${name}-${index + 1}`);
  }
  await scrollTo(content, 0);
}

/** The content of the page `selector` on screen. */
const pageContent = (page: Page, selector: string) =>
  page.locator(`${selector} ion-content`);

async function openPage(page: Page, tile: string, path: string): Promise<void> {
  await page.getByRole('button', { name: tile }).click();
  await expect(page).toHaveURL(new RegExp(`/brew-parameter/${path}$`));
}

async function back(page: Page): Promise<void> {
  await page
    .getByRole('banner')
    .getByRole('button', { name: 'Back', exact: true })
    .click();
  await expect(page).toHaveURL(/\/home\/profile\/brew-parameter$/);
}

test('brew parameter pages', async ({ page }) => {
  test.setTimeout(300_000);
  await startWithSkippedFirstRun(page);
  await openFromProfile(page, 'Brew fields');
  await expect(page).toHaveURL(/\/home\/profile\/brew-parameter$/);
  await shot(page, 'hub');

  await openPage(page, 'Manage parameters', 'manage');
  await expect(page.getByRole('checkbox').first()).toBeVisible();
  await shotsWhileScrolling(
    page,
    pageContent(page, 'manage-parameter'),
    'manage',
  );
  await back(page);

  await openPage(page, 'Sort parameters', 'sort');
  await expect(
    page.locator('sort-parameter ion-reorder').first(),
  ).toBeAttached();
  await shotsWhileScrolling(page, pageContent(page, 'sort-parameter'), 'sort');
  await back(page);

  await openPage(page, 'Define default parameters', 'default');
  const preset = page.getByRole('checkbox', { name: 'Preset Values?' });
  await expect(preset).toBeVisible();
  await shot(page, 'default-off');
  await preset.click();
  await expect(preset).toBeChecked();
  await shotsWhileScrolling(
    page,
    pageContent(page, 'default-parameter'),
    'default-on',
  );
  await back(page);

  await openPage(page, 'Define repeat parameters', 'repeat');
  await expect(page.getByRole('checkbox').first()).toBeVisible();
  await shotsWhileScrolling(
    page,
    pageContent(page, 'app-repeat-parameter'),
    'repeat',
  );
  await back(page);

  await openPage(page, 'List view parameters', 'listview');
  await expect(page.getByRole('checkbox').first()).toBeVisible();
  await shotsWhileScrolling(
    page,
    pageContent(page, 'list-view-parameter'),
    'listview',
  );
});

// The menu of the list no longer opens the parameters (K9); the form takes them
// over with "What do you record?" (BQ-988).
test.fixme('custom parameter tabs of a method', async ({ page }) => {
  test.setTimeout(300_000);
  await startWithPreparations(page);
  await preparationAction(page, PREPARATIONS.espresso, 'Customize parameters');
  await page.getByRole('checkbox', { name: 'Use custom parameters' }).click();
  const dialog = page.locator('app-preparation-custom-parameters');
  await expect(dialog.getByRole('tab')).toHaveCount(5);
  const content = dialog.locator('ion-content');
  for (const [tab, name] of [
    ['Manage', 'manage'],
    ['Default', 'default'],
    ['Sort', 'sort'],
    ['List view parameters', 'listview'],
    ['Repeat', 'repeat'],
  ]) {
    await showTab(dialog.getByRole('tab', { name: tab, exact: true }));
    await shotsWhileScrolling(page, content, `method-${name}`);
  }
  await page.keyboard.press('Escape');
  await dialogsClosed(page);
});
