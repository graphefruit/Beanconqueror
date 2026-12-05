import type { ClipboardPlugin } from '@capacitor/clipboard';
import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import {
  connectYoumodMachine,
  openProfiles,
  sanremoDataSet,
  storedSanremoEntries,
} from './support/sanremo-profiles';

/**
 * The profiles of a Sanremo YOU with the custom firmware: the list with the shipped profiles, a
 * new own profile, loading it onto a key with the question before a built-in profile is
 * overwritten, and sharing it as a link that the app takes back as a new profile.
 */

function openLink(page: Page, url: string): Promise<void> {
  return page.evaluate((link) => {
    const ng = (
      window as unknown as { ng: { getComponent(e: Element): unknown } }
    ).ng;
    const app = ng.getComponent(document.querySelector('app-root')!) as {
      intentHandlerService: { openLink(url: string): void };
    };
    app.intentHandlerService.openLink(link);
  }, url);
}

test('a new profile goes onto P1 after the question, and its link comes back as a copy', async ({
  page,
  native,
}) => {
  const copied: string[] = [];
  await native.mockCapacitor<ClipboardPlugin>('Clipboard', {
    write: ({ string }) => {
      copied.push(string ?? '');
    },
  });
  const machine = await connectYoumodMachine(page);
  const { data, machine: uuid } = sanremoDataSet();
  await openProfiles(page, data, uuid);

  await expect(
    page.getByRole('heading', { level: 1, name: 'Profiles' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Built in, 11 profiles' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Library, 45 profiles' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: /^Damian LRv3/ }),
  ).toContainText('on P1');

  await page.getByRole('button', { name: 'New profile' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'New profile' }),
  ).toBeVisible();
  await expect(page.getByRole('img', { name: /^Preview: / })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Stage 1, Pressure 9.0 bar, until 30 s' }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Load onto the machine' }).click();
  const sheet = page.getByRole('dialog', { name: 'Load onto the machine' });
  await expect(
    sheet.getByRole('radio', {
      name: 'P1 · slot 1, there now: Damian LRv3, built in',
    }),
  ).toBeChecked();
  await sheet.getByRole('button', { name: 'Load onto P1' }).click();

  const question = page.getByRole('dialog', { name: 'Overwrite P1?' });
  await expect(question).toContainText('built-in profile “Damian LRv3”');
  await expect(question.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await question.getByRole('button', { name: 'Overwrite' }).click();

  await expect(sheet.getByText('Sent, not confirmed')).toBeVisible();
  // Knock, the 256 bytes with their escapes, and slot 0 last.
  expect(machine.keyTea.slice(0, 3)).toEqual([241, 242, 243]);
  expect(machine.keyTea.at(-1)).toBe(0);
  expect(machine.keyTea.length).toBeGreaterThanOrEqual(260);
  const stored = await storedSanremoEntries(page);
  expect(stored?.find((entry) => entry['kind'] === 'slot')).toEqual(
    expect.objectContaining({
      machine: uuid,
      slot: 0,
      state: 'sent',
      name: 'New profile',
    }),
  );
  await sheet.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('On the machine: P1 · slot 1')).toBeVisible();

  await page.getByRole('button', { name: 'Share profile' }).click();
  const share = page.getByRole('dialog', { name: 'Share profile' });
  await expect(
    share.getByRole('img', {
      name: 'QR code with the link to the profile New profile',
    }),
  ).toBeVisible();
  await share.getByRole('button', { name: /^Copy link/ }).click();
  await expect.poll(() => copied.length).toBe(1);
  expect(copied[0]).toMatch(
    /^https:\/\/beanconqueror\.com\/app\/sanremo-you-profile\/#[A-Za-z0-9_-]+$/,
  );
  await share.getByRole('button', { name: 'Close' }).click();

  await openLink(page, copied[0]);
  const preview = page.getByRole('dialog', { name: 'Profile from link' });
  await expect(preview).toContainText('“New profile (2)”');
  await expect(preview.getByRole('button', { name: 'Save' })).toBeFocused();
  await preview.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('“New profile (2)” saved')).toBeVisible();
  const profiles = (await storedSanremoEntries(page))?.filter(
    (entry) => entry['kind'] === 'profile',
  );
  expect(profiles?.map((entry) => entry['name'])).toEqual([
    'New profile',
    'New profile (2)',
  ]);

  await openLink(page, copied[0].slice(0, -4) + 'AAAA');
  const broken = page.getByRole('dialog', { name: 'Link damaged' });
  await expect(broken).toContainText('Nothing was saved.');
  await broken.getByRole('button', { name: 'Close' }).click();
  expect(
    (await storedSanremoEntries(page))?.filter(
      (entry) => entry['kind'] === 'profile',
    ).length,
  ).toBe(2);
});
