import type { ClipboardPlugin } from '@capacitor/clipboard';
import { devices, type Locator, type Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { doubleTextSize, expectNoAxeViolations, settle } from './support/axe';
import { BEANS } from './support/bean-data';
import { beanAction, startWithBeans, storedBean } from './support/beans';
import { fakeNfc } from './support/scan';
import { toast } from './support/toast';

/**
 * The sheet "QR code and NFC" of a bean in the browser: NFC and the clipboard are faked at the
 * plugin boundary, the platform comes from the user agent.
 */

const TITLE = 'QR code and NFC';

test.use({ userAgent: devices['Pixel 7'].userAgent });

function row(page: Page, name: string): Locator {
  return page.getByRole('button', { name });
}

async function openCodeSheet(page: Page): Promise<void> {
  await beanAction(page, BEANS.alpha, 'Share …');
  await page.getByRole('menuitem', { name: TITLE, exact: true }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: TITLE }),
  ).toBeFocused();
}

test('the code of a bean is made for an action, copied as a link and written to a tag', async ({
  page,
  native,
}) => {
  const copied: string[] = [];
  await native.mockCapacitor<ClipboardPlugin>('Clipboard', {
    write: ({ string }) => {
      copied.push(string ?? '');
    },
  });
  const nfc = await fakeNfc(native, 'NFC_OK');
  await startWithBeans(page);
  await openCodeSheet(page);

  // The code is stored with the bean, so the next time it is the same.
  await expect(row(page, 'Copy link')).toBeVisible();
  const { internal_share_code: code } = await storedBean(page, BEANS.alpha);
  expect(code).toMatch(/^[0-9A-Z]{6}$/);

  const action = page.getByRole('button', {
    name: /^When scanned/,
  });
  await expect(action).toContainText('Start brew');
  await action.click();
  await expect(page.getByRole('radio')).toHaveCount(6);
  await page.getByRole('radio', { name: 'Detail view' }).click();
  await expect(action).toContainText('Detail view');
  await expect(action).toBeFocused();
  await expect(
    page.getByRole('img', {
      name: `QR code of ${BEANS.alpha}: Detail view`,
    }),
  ).toBeVisible();

  await row(page, 'Copy link').click();
  await expect(toast(page, 'Added to clipboard')).toBeVisible();
  expect(copied).toEqual([`beanconqueror://int/bean/${code}/DETAIL`]);

  await row(page, 'Write NFC tag').click();
  await expect(
    row(page, 'Write NFC tag Hold your phone to the tag.'),
  ).toBeVisible();
  await native.emit('CapacitorNfc', 'nfcEvent', { type: 'ndef', tag: {} });
  await expect(
    page.getByRole('paragraph').filter({ hasText: 'NFC tag written' }),
  ).toBeInViewport();
  expect(nfc.written).toEqual([
    `https://beanconqueror.com/app/nfc/#${code}/DETAIL`,
  ]);
  await expectNoAxeViolations(page);
});

test('without NFC there is no row for it, and every row is one button', async ({
  page,
  native,
}) => {
  await fakeNfc(native, 'none');
  await startWithBeans(page);
  await openCodeSheet(page);

  for (const name of ['Download QR code', 'Copy link']) {
    await expect(page.getByRole('button', { name, exact: true })).toHaveCount(
      1,
    );
  }
  await expect(page.getByRole('button', { name: /NFC tag/ })).toHaveCount(0);

  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: TITLE }),
  ).toHaveCount(0);
});

/** The parts of the open sheet whose text or picture is wider than its place or the screen. */
function cutOff(page: Page): Promise<string[]> {
  return page.getByRole('dialog').evaluate((sheet) =>
    [...sheet.querySelectorAll<HTMLElement>('*')]
      .filter((part) => part.getClientRects().length > 0)
      .filter((part) => {
        const { left, right } = part.getBoundingClientRect();
        return (
          left < 0 ||
          right > window.innerWidth ||
          (getComputedStyle(part).display !== 'inline' &&
            part.scrollWidth > part.clientWidth + 1)
        );
      })
      .map((part) => `${part.tagName} ${part.className}`),
  );
}

test('on the smallest phone at 200 % nothing of the sheet is cut off', async ({
  page,
  native,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await fakeNfc(native, 'NFC_OK');
  await startWithBeans(page);
  await openCodeSheet(page);
  await doubleTextSize(page);

  await page.getByRole('button', { name: /^When scanned/ }).click();
  await page
    .getByRole('radio', { name: 'Start brew and choose preparation' })
    .click();
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(page.getByRole('img', { name: /^QR code of/ })).toBeVisible();
  expect(await cutOff(page)).toEqual([]);

  await row(page, 'Write NFC tag').click();
  await expect(
    page.getByRole('paragraph').filter({ hasText: 'Hold your phone' }),
  ).toBeInViewport({ ratio: 1 });
  await native.emit('CapacitorNfc', 'nfcEvent', { type: 'ndef', tag: {} });
  await expect(
    page.getByRole('paragraph').filter({ hasText: 'NFC tag written' }),
  ).toBeInViewport();
  expect(await cutOff(page)).toEqual([]);
});

test('the row to write a tag keeps its place while it waits for one', async ({
  page,
  native,
}) => {
  await fakeNfc(native, 'NFC_OK');
  await startWithBeans(page);
  await openCodeSheet(page);
  await expect(page.getByRole('img', { name: /^QR code of/ })).toBeVisible();
  await settle(page);
  const before = await row(page, 'Write NFC tag').boundingBox();

  await row(page, 'Write NFC tag').click();
  await expect(
    row(page, 'Write NFC tag Hold your phone to the tag.'),
  ).toBeVisible();
  await settle(page);

  expect(await row(page, 'Write NFC tag').boundingBox()).toEqual(before);
});
