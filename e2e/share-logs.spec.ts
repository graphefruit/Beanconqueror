import type { ClipboardPlugin } from '@capacitor/clipboard';
import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { startWithSkippedFirstRun } from './support/first-run';
import { infoHelp, logEntries, logPage } from './support/info';
import { openFromProfile } from './support/profile';

/**
 * The log can hold what the user entered. Before it leaves the device through
 * the share dialog, the app says so and asks; nothing is shared on Cancel.
 */

// The browser cannot write the file to share; the app logs that as an error.
test.use({ allowedConsoleErrors: [/^Share - could not write the file /] });

const HINT = /^The log helps to find errors\..*do not post it publicly\.$/;

async function openLogs(page: Page): Promise<void> {
  await openFromProfile(page, 'Info & help');
  await infoHelp(page).getByRole('button', { name: /^Logs/ }).click();
  await expect(page).toHaveURL(/\/info\/logs$/);
}

async function openEntries(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'View logs' }).click();
  await expect(page).toHaveURL(/\/info\/logs\/view$/);
}

test('the log page asks before it shares the log', async ({ page, native }) => {
  const copied: string[] = [];
  await native.mockCapacitor<ClipboardPlugin>('Clipboard', {
    write: ({ string }) => {
      copied.push(string ?? '');
    },
  });
  await startWithSkippedFirstRun(page);
  await openLogs(page);
  // The entries are a page of their own and a short list: thousands of them
  // at once left VoiceOver nothing to read or tap.
  await openEntries(page);
  const entries = logEntries(page);
  await expect(entries.first()).toBeVisible();
  expect(await entries.count()).toBeLessThanOrEqual(100);
  await page
    .getByRole('banner')
    .filter({ hasText: 'View logs' })
    .getByRole('button', { name: 'Back', exact: true })
    .click();
  await expect(page).toHaveURL(/\/info\/logs$/);
  const send = logPage(page).getByRole('button', {
    name: 'Share logs …',
    exact: true,
  });

  await send.click();
  const question = page.getByRole('alertdialog', { name: 'Share log?' });
  await expect(question).toBeVisible();
  await expect(question.getByText(HINT)).toBeVisible();
  // Focus moves into the question, so it is read first.
  await expect
    .poll(() =>
      question.evaluate((dialog) => dialog.contains(document.activeElement)),
    )
    .toBe(true);
  await question.getByRole('button', { name: 'Cancel' }).click();
  await expect(question).toHaveCount(0);

  await send.click();
  await question.getByRole('button', { name: 'Share' }).click();
  await expect(question).toHaveCount(0);

  // The browser cannot write the file to share, so the log is copied to the
  // clipboard instead, the earlier entries read from the device included.
  await expect(page.getByText('Added to clipboard')).toBeVisible();
  expect(copied).toHaveLength(1);
  expect(copied[0]).toMatch(/^\[.*App finished loading.*\]$/s);

  // The log shows that only the second request, the one agreed to, tried to
  // write the file.
  await openEntries(page);
  await expect(
    page.getByText(
      /writeFileForSharing for path - \["share\/Beanconqueror_logs_\d+\.json"\]/,
    ),
  ).toHaveCount(1);
});

test('the question names what is shared and gives the focus back', async ({
  page,
}) => {
  await startWithSkippedFirstRun(page);
  await openLogs(page);
  const send = logPage(page).getByRole('button', {
    name: 'Share logs …',
    exact: true,
  });

  await send.focus();
  await page.keyboard.press('Enter');
  const question = page.getByRole('alertdialog', { name: 'Share log?' });
  await expect(
    question.getByText(
      'A file with the app and system version, the device model, the types of your Bluetooth devices and your Bluetooth settings comes with it.',
      { exact: false },
    ),
  ).toBeVisible();

  await question.getByRole('button', { name: 'Cancel' }).click();
  await expect(question).toHaveCount(0);
  await expect(send).toBeFocused();
});

test('the question to share the log lies above the loading dialog', async ({
  page,
}) => {
  await page.clock.install();
  await startWithSkippedFirstRun(page);

  // A loading dialog only offers its buttons once a step hangs. The browser
  // has no step that does, so the dialog is opened through Angular's
  // development hooks and the fake clock lets the wait for its buttons pass.
  await page.evaluate(() => {
    const ng = (window as unknown as { ng: AngularDevHooks }).ng;
    const app = ng.getComponent(document.querySelector('app-root')!) as {
      uiAlert: {
        showLoadingMessage(m: string, t: boolean, d: boolean): Promise<void>;
      };
    };
    void app.uiAlert.showLoadingMessage('PLEASE_WAIT', true, true);
  });
  await expect(page.locator('loading-popover')).toBeAttached();
  await page.clock.fastForward(10_000);

  const send = page.getByRole('button', { name: 'Send logs' });
  await send.click();
  const question = page.getByRole('alertdialog', { name: 'Share log?' });
  await expect(question).toBeVisible();
  await expect(question.getByText(HINT)).toBeVisible();
  // Only the question is left to screen readers and the keyboard.
  await expect(send).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Send logs', includeHidden: true }),
  ).toHaveCount(1);
  await expect
    .poll(() =>
      question.evaluate((dialog) => dialog.contains(document.activeElement)),
    )
    .toBe(true);

  await question.getByRole('button', { name: 'Cancel' }).click();
  await expect(question).toHaveCount(0);
  await expect(send).toBeVisible();
});

interface AngularDevHooks {
  getComponent(element: Element): unknown;
}
