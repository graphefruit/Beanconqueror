import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { expectScreenContract } from './support/a11y-contract';
import {
  connectMachine,
  openBaristaMode,
  startWithShots,
} from './support/baristamode';
import { brewAction, tapAddBrew } from './support/brew-form';
import { startWithFirstBrew } from './support/first-brew';

/**
 * The screens of a brew that are built anew: the app opens them where it opened those before, and
 * they keep the contract of every screen from their first day on.
 */
async function expectDialog(page: Page, heading: string): Promise<void> {
  await expect(
    page.getByRole('heading', { level: 1, name: heading }),
  ).toBeVisible();
  await expectScreenContract(page, { heading });
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

test('a new brew opens from the list, and "Back" leads there again', async ({
  page,
}) => {
  await startWithFirstBrew(page);

  await tapAddBrew(page);

  await expectDialog(page, 'New brew');
});

test('a stored brew opens from its card, and "Back" leads there again', async ({
  page,
}) => {
  await startWithFirstBrew(page);

  await brewAction(page, 'Edit');

  await expectDialog(page, 'Edit brew');
});

test('the barista mode opens from the profile, and "Back" leads there again', async ({
  page,
}) => {
  await connectMachine(page);
  await startWithShots(page);

  await openBaristaMode(page);

  await expect(
    page.getByRole('heading', { level: 1, name: 'Baristamode' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page).toHaveURL(/\/home\/profile$/);
});
