import type { Locator, Page } from '@playwright/test';

/** The content of Info & help on show; the group pages left behind stay hidden in the stack. */
const INFO_HELP = 'app-settings-group-page:not(.ion-page-hidden) app-info-help';

/** The content of the log page. */
const LOG_CONTENT = 'log ion-content';

/** The content of the group Info & help on show. */
export function infoHelp(page: Page): Locator {
  return page.locator(INFO_HELP);
}

/** The content of the log page. */
export function logPage(page: Page): Locator {
  return page.locator(LOG_CONTENT);
}
