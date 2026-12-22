import { devices, type Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { expectNoAxeViolations } from './support/axe';
import {
  BREW_TEST_START,
  brewAction,
  brewField,
  fillBrewField,
  openAddBrew,
  saveBrew,
} from './support/brew-form';
import { chooseMethod } from './support/brew-methods';
import { startWithFirstBrew, type FirstBrewData } from './support/first-brew';
import { addMove2, fakeMove2, switchMove2 } from './support/move2';
import { readStoredValue } from './support/stored-values';
import { toast } from './support/toast';

/**
 * A brew that is not saved yet stays in its form: the countdown of automatic
 * saving belongs to the brew that stopped, no other way in opens a brew form
 * over a recording, and a machine that goes out of reach neither covers nor
 * closes the form.
 */

async function start(
  page: Page,
  change?: (data: FirstBrewData) => void,
): Promise<void> {
  await page.clock.install({ time: BREW_TEST_START });
  await startWithFirstBrew(page, BREW_TEST_START, change);
}

const saveAutomatically = (data: FirstBrewData): void => {
  data.SETTINGS[0].brew_save_automatic_active = true;
};

const seconds = (page: Page, count: number) =>
  page.clock.fastForward(count * 1000);
const done = (page: Page) => page.getByRole('button', { name: /^Done\b/ });
const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });
const countdown = (page: Page) => toast(page, 'Saving brew in');
const forms = (page: Page) => page.getByRole('dialog');

async function startTimer(page: Page): Promise<void> {
  await button(page, 'Start timer').click();
  await expect(done(page)).toBeVisible();
}

/** The brews in the database. */
async function storedBrews(
  page: Page,
): Promise<{ note: string; brew_time: number }[]> {
  return (await readStoredValue(page, 'BREWS')) ?? [];
}

test.describe('saving automatically', () => {
  test('saves the brew once the countdown after the stop has run out', async ({
    page,
  }) => {
    await start(page, saveAutomatically);
    await openAddBrew(page);
    await startTimer(page);
    await seconds(page, 5);
    await done(page).click();
    await expect(countdown(page)).toBeVisible();

    await seconds(page, 6);

    await expect(forms(page)).toHaveCount(0);
    await expect.poll(() => storedBrews(page)).toHaveLength(2);
  });

  test('ends when the brew goes on or is saved by hand, and saves no other brew', async ({
    page,
  }) => {
    await start(page, saveAutomatically);
    await openAddBrew(page);
    await startTimer(page);
    await seconds(page, 5);
    await done(page).click();
    await expect(countdown(page)).toBeVisible();

    await button(page, 'Resume timer').click();
    await expect(countdown(page)).toHaveCount(0);
    await seconds(page, 10);
    await expect(done(page)).toBeVisible();
    expect(await storedBrews(page)).toHaveLength(1);

    await done(page).click();
    await expect(countdown(page)).toBeVisible();
    await button(page, 'Cancel').click();
    await expect(countdown(page)).toHaveCount(0);
    await button(page, 'Resume timer').click();
    await done(page).click();
    await expect(countdown(page)).toBeVisible();
    await saveBrew(page);
    await expect(countdown(page)).toHaveCount(0);

    await openAddBrew(page);
    await seconds(page, 10);
    await expect(brewField(page, 'Creation Date')).toBeVisible();
    expect(await storedBrews(page)).toHaveLength(2);
  });

  test('counts nothing down while a stored brew is edited', async ({
    page,
  }) => {
    await start(page, saveAutomatically);
    await brewAction(page, 'Edit');
    await startTimer(page);
    await seconds(page, 5);
    await done(page).click();
    await expect(button(page, 'Resume timer')).toBeVisible();
    await seconds(page, 1);

    await expect(countdown(page)).toHaveCount(0);
  });
});

test.describe('another way in during a recording', () => {
  // The quick actions of the app icon exist on iOS only.
  test.use({ userAgent: devices['iPhone 15'].userAgent });

  test('opens no second brew over the recording of an edited brew', async ({
    page,
    native,
  }) => {
    await native.mockCapacitor('QuickAction', {});
    await start(page);
    await brewAction(page, 'Edit');
    await startTimer(page);

    await native.emit('QuickAction', 'quickAction', { type: 'Brew' });

    await expect(
      toast(page, 'A recording is still running. Finish it first.'),
    ).toBeVisible();
    await expect(forms(page)).toHaveCount(1);
    await expect(done(page)).toBeVisible();
  });
});

test.describe('a Move 2 that is switched off after the shot', () => {
  const group = (page: Page) =>
    page.getByRole('region', { name: 'Machine, Move 2', exact: true });
  const settings = (page: Page) =>
    page.getByRole('heading', { name: 'Move 2', exact: true });

  test('says so in its group, and the brew can still be finished and saved', async ({
    page,
  }) => {
    await fakeMove2(page);
    await start(page, addMove2);
    await openAddBrew(page);
    await chooseMethod(page, 'Move 2');
    await expect(settings(page)).toBeVisible();
    await startTimer(page);
    await seconds(page, 25);
    await done(page).click();
    await expect(button(page, 'Resume timer')).toBeVisible();

    await switchMove2(page, false);

    await expect(group(page)).toContainText('Not reachable');
    await expect(group(page)).toContainText('Is the machine switched on');
    // The time in which the message with "Cancel" came over the form.
    await seconds(page, 6);
    await expect(forms(page)).toHaveCount(1);
    await expectNoAxeViolations(page);
    await fillBrewField(page, 'Notes', 'Off after the shot');
    await saveBrew(page);

    await expect
      .poll(() => storedBrews(page))
      .toContainEqual(
        expect.objectContaining({
          note: 'Off after the shot',
          brew_time: expect.any(Number),
        }),
      );
  });

  test('connects again on a tap', async ({ page }) => {
    await fakeMove2(page);
    await start(page, addMove2);
    await openAddBrew(page);
    await chooseMethod(page, 'Move 2');
    await expect(settings(page)).toBeVisible();
    await switchMove2(page, false);
    const again = group(page).getByRole('button', { name: 'Connect again' });
    await expect(again).toBeVisible();

    await switchMove2(page, true);
    await again.click();

    await expect(settings(page)).toBeVisible();
    await expect(settings(page)).toBeFocused();
    await expect(toast(page, 'Reconnection was successful')).toBeVisible();
    await expect(group(page)).toHaveCount(0);
  });

  test('is asked on after a tap in vain, and a brew started meanwhile tells that no shot began', async ({
    page,
  }) => {
    await fakeMove2(page);
    await start(page, addMove2);
    await openAddBrew(page);
    await chooseMethod(page, 'Move 2');
    await expect(settings(page)).toBeVisible();
    await switchMove2(page, false);
    const again = group(page).getByRole('button', { name: 'Connect again' });
    await again.click();
    await expect(
      group(page).getByRole('button', { name: 'searching …' }),
    ).toBeVisible();
    // The driver tries twice before it tells that there is no answer.
    await page.clock.runFor(30_000);
    await expect(again).toBeVisible();

    await startTimer(page);
    await expect(toast(page, 'The shot could not be started.')).toBeVisible();
    // The driver goes on by itself while the brew runs.
    await expect(group(page)).toContainText('Not reachable');
    await expect(again).toHaveCount(0);

    await switchMove2(page, true);
    await page.clock.runFor(15_000);
    await expect(settings(page)).toBeVisible();
    await expect(done(page)).toBeVisible();
  });
});
