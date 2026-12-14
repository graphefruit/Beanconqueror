import type { Locator, Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { dialogsClosed, showTab } from '../support/beans';
import { startWithSkippedFirstRun } from '../support/first-run';
import {
  openPreparationDetailRow,
  PREPARATIONS,
  startWithPreparations,
} from '../support/preparations';
import { openFromProfile } from '../support/profile';

/**
 * The screens of Profile › Fields: the overview, the template, which shares
 * its editor with the fields of a method, and the fields of a bean, for
 * `pnpm e2e:screens` (see playwright.screens.config.ts).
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

async function back(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Back', exact: true }).last().click();
  await expect(page).toHaveURL(/\/home\/profile\/fields$/);
}

test('fields pages', async ({ page }) => {
  test.setTimeout(300_000);
  await startWithSkippedFirstRun(page);
  await openFromProfile(page, 'Brew fields');
  await expect(page).toHaveURL(/\/home\/profile\/fields$/);
  await shot(page, 'overview');

  await page.getByRole('button', { name: /^Template/ }).click();
  await expect(page).toHaveURL(/\/home\/profile\/fields\/template$/);
  const template = pageContent(page, 'app-fields-template-page');
  for (const [tab, name] of [
    ['Fields', 'template-fields'],
    ['Preview', 'template-preview'],
  ]) {
    await showTab(page.getByRole('tab', { name: tab, exact: true }));
    await shotsWhileScrolling(page, template, name);
  }
  await back(page);

  const beans = pageContent(page, 'app-fields-beans-page');
  await page.getByRole('button', { name: /^In the form/ }).click();
  await expect(page.getByRole('switch').first()).toBeVisible();
  await shot(page, 'beans-form-closed');
  await page.getByRole('button', { name: /^Not in the form/ }).click();
  await shotsWhileScrolling(page, beans, 'beans-form-open');
  await back(page);

  const card = pageContent(page, 'app-fields-bean-card-page');
  await page.getByRole('button', { name: /^On the card/ }).click();
  for (const [tab, name] of [
    ['Fields', 'beans-card-fields'],
    ['Preview', 'beans-card-preview'],
  ]) {
    await showTab(page.getByRole('tab', { name: tab, exact: true }));
    await shotsWhileScrolling(page, card, name);
  }
  await back(page);
});

// The fields of a method open from its detail (K9): one list and its preview.
test('fields of a method', async ({ page }) => {
  test.setTimeout(300_000);
  await startWithPreparations(page);
  // As the template: the template's fields, until the first change.
  await openPreparationDetailRow(page, PREPARATIONS.espresso, /^Fields/);
  // Ionic slots the dialog's content in; the page behind it is hidden.
  await expect(page.getByRole('tab')).toHaveCount(2);
  const content = pageContent(page, 'app-preparation-custom-parameters');
  for (const [tab, name] of [
    ['Fields', 'fields'],
    ['Preview', 'preview'],
  ]) {
    await showTab(page.getByRole('tab', { name: tab, exact: true }));
    await shotsWhileScrolling(page, content, `method-${name}`);
  }
  await page.keyboard.press('Escape');
  await dialogsClosed(page);
});
