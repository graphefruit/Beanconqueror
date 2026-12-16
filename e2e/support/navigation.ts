import { expect, type Locator, type Page } from '@playwright/test';

import { mainTabName, text } from './texts';

/** The name of the main navigation in either language the tests run in. */
const MAIN_NAVIGATION = new RegExp(
  `^(${text('en', 'A11Y.MAIN_NAVIGATION')}|${text('de', 'A11Y.MAIN_NAVIGATION')})$`,
);

/**
 * A section of the main navigation by its label: a tab of the tab bar on phones
 * and portrait tablets, a link of the navigation rail on landscape tablets
 * (home.page.scss). Only one of them is shown, the other is hidden from the
 * accessibility tree. The name may go on with the hint of a red mark.
 */
export function mainNavItem(page: Page, label: string): Locator {
  const nav = page.getByRole('navigation', { name: MAIN_NAVIGATION });
  const name = mainTabName(label);
  return nav.getByRole('tab', { name }).or(nav.getByRole('link', { name }));
}

/** The section of the main navigation while it is the one shown. */
export function currentMainNavItem(page: Page, label: string): Locator {
  return mainNavItem(page, label).and(
    // eslint-disable-next-line playwright/no-raw-locators -- a tab is selected, a link is the current page; no role option covers both
    page.locator('[aria-selected="true"], [aria-current="page"]'),
  );
}

/** Shows a section through the main navigation and waits until it is the current one. */
export async function openTab(page: Page, label: string): Promise<void> {
  await mainNavItem(page, label).click();
  await expect(currentMainNavItem(page, label)).toBeVisible();
}

/**
 * Shows a screen the way the router does, without a reload, and waits until
 * the screen before is gone. Ionic keeps that screen hidden in its stack, and
 * during the transition both are visible: a check or click right after the URL
 * change could find the same button or heading on the screen before.
 */
export async function showScreen(page: Page, route: string): Promise<void> {
  const shown = page.locator('[data-e2e-shown]');
  await page
    .getByRole('heading', { level: 1 })
    .evaluateAll((headings) =>
      headings
        .filter((heading) => heading.checkVisibility())
        .forEach((heading) => heading.setAttribute('data-e2e-shown', '')),
    );
  await page.evaluate((path) => {
    history.pushState({}, '', path);
    dispatchEvent(new PopStateEvent('popstate'));
  }, route);
  await expect(page).toHaveURL(new RegExp(`${route}$`));
  await expect(shown.filter({ visible: true })).toHaveCount(0);
  await shown.evaluateAll((headings) =>
    headings.forEach((heading) => heading.removeAttribute('data-e2e-shown')),
  );
}
