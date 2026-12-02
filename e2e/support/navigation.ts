import { expect, type Page } from '@playwright/test';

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
