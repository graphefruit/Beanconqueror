import type { Locator, Page } from '@playwright/test';

/** The sheet "Freeze <name>". */
export function freezeSheet(page: Page, name: string): Locator {
  return page.getByRole('dialog').filter({
    has: page.getByRole('heading', { level: 1, name: `Freeze ${name}` }),
  });
}
