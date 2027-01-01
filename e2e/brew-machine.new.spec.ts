import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import {
  brewField,
  finishBrew,
  openAddBrew,
  startBrew,
} from './support/brew-form';
import {
  addSanremo,
  connectSanremo,
  type Method,
} from './support/brew-methods';
import { startWithFirstBrew, type FirstBrewData } from './support/first-brew';
import { addMove2, fakeMove2, switchMove2 } from './support/move2';

/**
 * The form of a brew looks for the machine of its method by itself, and says in its row how that
 * stands. Nothing covers the form meanwhile.
 */

/** The brew before was made with this method, so the form opens with it. */
const madeWith =
  (add: (data: FirstBrewData) => Method) =>
  (data: FirstBrewData): void => {
    data.BREWS[0].method_of_preparation = add(data).config.uuid;
  };
const machine = (page: Page, name: string, stands: string) =>
  page.getByRole('button', { name: new RegExp(`^${name}, (.*, )?${stands}$`) });

test('a machine over Bluetooth is there, goes, and a brew goes on without it', async ({
  page,
}) => {
  await fakeMove2(page);
  await startWithFirstBrew(page, new Date(), madeWith(addMove2));
  await openAddBrew(page);
  await expect(machine(page, 'Profitec Move 2', 'connected')).toBeVisible();

  await switchMove2(page, false);
  await expect(machine(page, 'Profitec Move 2', 'unreachable')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(1);

  await startBrew(page);
  await finishBrew(page);
});

test('a machine in the network is looked for until it answers', async ({
  page,
}) => {
  let answer = () => undefined as void;
  await connectSanremo(
    page,
    'on',
    new Promise<void>((resolve) => (answer = resolve)),
  );
  await startWithFirstBrew(page, new Date(), madeWith(addSanremo));
  await openAddBrew(page);
  await expect(machine(page, 'Sanremo YOU', 'searching …')).toBeVisible();
  await brewField(page, 'Notes').fill('While it is looked for');

  answer();
  await expect(machine(page, 'Sanremo YOU', 'on')).toBeVisible();
  await expect(brewField(page, 'Notes')).toHaveValue('While it is looked for');
});

test.describe('a machine in the network that does not answer', () => {
  // The browser and the driver log that the request failed.
  test.use({ allowedConsoleErrors: [/Failed to load resource|SanremoYOU/] });

  test('is told in its row', async ({ page }) => {
    await connectSanremo(page, 'unreachable');
    await startWithFirstBrew(page, new Date(), madeWith(addSanremo));
    await openAddBrew(page);
    await expect(machine(page, 'Sanremo YOU', 'unreachable')).toBeVisible();
  });
});
