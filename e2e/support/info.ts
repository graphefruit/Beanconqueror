import type { Locator, Page } from '@playwright/test';

/** The content of Info & help on show; the group pages left behind stay hidden in the stack. */
const INFO_HELP = 'app-settings-group-page:not(.ion-page-hidden) app-info-help';

/** The content of the log page. */
const LOG_CONTENT = 'log ion-content';

/** The content of the group Info & help on show. */
export function infoHelp(page: Page): Locator {
  return page.locator(INFO_HELP);
}

/** The content of Info & help › What's new. */
const WHATS_NEW_CONTENT = 'app-whats-new-page ion-content';

export function whatsNewPage(page: Page): Locator {
  return page.locator(WHATS_NEW_CONTENT);
}

/** "What's new" after an update: Ionic slots it outside the dialog role of its modal. */
const WHATS_NEW_DIALOG = 'app-whats-new-popover';

export function whatsNewDialog(page: Page): Locator {
  return page.locator(WHATS_NEW_DIALOG);
}

/** The content of the log page. */
export function logPage(page: Page): Locator {
  return page.locator(LOG_CONTENT);
}

/** The entries of the log, newest first. */
export function logEntries(page: Page): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return page.locator('app-log-view ol').getByRole('listitem');
}
