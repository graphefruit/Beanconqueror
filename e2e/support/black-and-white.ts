import type { Page } from '@playwright/test';

/** Whether the page is in black and white only, as the attribute for the styles says. */
export async function inBlackAndWhite(page: Page): Promise<boolean> {
  return page.evaluate(
    () => document.documentElement.dataset['prefBlackAndWhite'] === 'true',
  );
}
