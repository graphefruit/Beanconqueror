import { expect, type Locator, type Page } from '@playwright/test';

/**
 * The toast showing `text`. Screen readers announce toasts from the app's
 * live region (`.cdk-live-announcer-element`), which holds the same text for a
 * while, so `page.getByText` would find it twice. The toast's message sits in
 * an element with role="status".
 */
export function toast(page: Page, text: string): Locator {
  return page.getByRole('status').filter({ hasText: text });
}

/** The CDK live region; it has no role of its own. */
const LIVE_ANNOUNCER = '.cdk-live-announcer-element';

/** The live region the app speaks its status messages through. */
export function liveAnnouncer(page: Page): Locator {
  return page.locator(LIVE_ANNOUNCER);
}

/** A button of the toast showing `message`; an earlier toast may still be there. */
export function toastButton(
  page: Page,
  message: string,
  name: 'Undo' | 'Show' | 'Discard',
): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  const toasts = page.locator('ion-toast');
  return toasts
    .filter({ hasText: message })
    .getByRole('button', { name, exact: true });
}

/** The time of the toast showing `message` is over: what it offers is passed up. */
export async function toastRunsOut(page: Page, message: string): Promise<void> {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  const shown = page.locator('ion-toast').filter({ hasText: message });
  // An earlier one with the same words may still be on its way out; that one answers false.
  await expect
    .poll(() =>
      shown.evaluateAll(async (toasts) => {
        for (const toast of toasts as (HTMLElement & {
          dismiss(data: undefined, role: string): Promise<boolean>;
        })[]) {
          if (await toast.dismiss(undefined, 'timeout')) {
            return true;
          }
        }
        return false;
      }),
    )
    .toBe(true);
}

/** The lower edge of the toast showing `message`: one without a key is lower in height. */
export async function toastEdge(page: Page, message: string): Promise<number> {
  return (await toastBox(page, message)).bottom;
}

/** Where the toast showing `message` lies, its edge included. */
export function toastBox(
  page: Page,
  message: string,
): Promise<{ readonly top: number; readonly bottom: number }> {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  const shown = page.locator('ion-toast').filter({ hasText: message });
  return shown.evaluate((toast) => {
    const { top, bottom } = toast
      .shadowRoot!.querySelector('.toast-wrapper')!
      .getBoundingClientRect();
    return { top, bottom };
  });
}
