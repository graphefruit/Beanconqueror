import type { Locator, Page } from '@playwright/test';

import { expect } from '../fixtures';

interface AngularDevHooks {
  getComponent(element: Element): unknown;
}

/** What the app calls while it works (`UIAlert`). */
interface LoadingCalls {
  showLoadingMessage(
    message: string,
    translate: boolean,
    closable: boolean,
  ): Promise<void>;
  setLoadingProgress(message: string, done: number, total: number): void;
  hideLoadingSpinner(): Promise<void>;
}

/**
 * Calls the app as a step that works does, through Angular's development hooks: no step in the
 * browser takes long enough to look at its card.
 */
async function call<Name extends keyof LoadingCalls>(
  page: Page,
  name: Name,
  args: Parameters<LoadingCalls[Name]>,
): Promise<void> {
  await page.evaluate(
    ([method, given]) => {
      const ng = (window as unknown as { ng: AngularDevHooks }).ng;
      const { uiAlert } = ng.getComponent(
        document.querySelector('app-root')!,
      ) as { uiAlert: Record<string, (...args: unknown[]) => unknown> };
      void uiAlert[method](...given);
    },
    [name, args] as const,
  );
}

/** Opens the card with the text of `key`; `closable` as over the save of a new brew. */
export async function openLoadingCard(
  page: Page,
  key: string,
  { closable = false } = {},
): Promise<Locator> {
  await call(page, 'showLoadingMessage', [key, true, closable]);
  // eslint-disable-next-line playwright/no-raw-locators -- the dialog is as large as the screen
  const card = page.locator('loading-popover .card');
  await expect(card).toBeVisible();
  return card;
}

export function tellProgress(
  page: Page,
  message: string,
  done: number,
  total: number,
): Promise<void> {
  return call(page, 'setLoadingProgress', [message, done, total]);
}

export function endLoading(page: Page): Promise<void> {
  return call(page, 'hideLoadingSpinner', []);
}
