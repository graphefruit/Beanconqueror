import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { expectNoAxeViolations, setDarkTheme } from './support/axe';
import { pressHardwareBack } from './support/back-button';
import {
  doneButton,
  leaveBrewForm,
  openAddBrew,
  resumeButton,
  startBrew,
} from './support/brew-form';
import { startWithFirstBrew } from './support/first-brew';

/**
 * Nothing that was recorded is lost without a question, whichever way somebody leaves the form of
 * a brew. The question is a dialog of its own: it has the focus, and "Back" closes it alone.
 */
const WAYS: Readonly<Record<string, (page: Page) => Promise<void>>> = {
  '"Close"': leaveBrewForm,
  'the back button of the phone': pressHardwareBack,
  Escape: (page) => page.keyboard.press('Escape'),
};

const forms = (page: Page) => page.getByRole('dialog');
const question = (page: Page, name: string) =>
  page.getByRole('alertdialog', { name, exact: true });
const answer = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });

test.beforeEach(async ({ page }) => {
  await startWithFirstBrew(page);
  await openAddBrew(page);
  await startBrew(page);
});

for (const [way, leave] of Object.entries(WAYS)) {
  test(`${way} asks before a brew that runs is lost, and the brew goes on`, async ({
    page,
  }) => {
    await leave(page);

    const goOn = answer(page, 'Keep recording');
    await expect(goOn).toBeFocused();
    await expect(goOn).toHaveAccessibleDescription(
      'The brew is not saved yet.',
    );
    await expect(question(page, 'Recording')).toBeVisible();
    await goOn.click();
    await expect(question(page, 'Recording')).toHaveCount(0);
    await expect(doneButton(page)).toBeVisible();
    await expect(forms(page)).toHaveCount(1);
  });
}

test('"Back" and Escape close the question and not the brew', async ({
  page,
}) => {
  for (const close of [
    () => pressHardwareBack(page),
    () => page.keyboard.press('Escape'),
  ]) {
    await leaveBrewForm(page);
    await expect(answer(page, 'Keep recording')).toBeFocused();
    await close();
    await expect(question(page, 'Recording')).toHaveCount(0);
    await expect(doneButton(page)).toBeVisible();
  }
});

test('the brew can be ended beside the question, which goes then', async ({
  page,
}) => {
  await leaveBrewForm(page);
  await expect(question(page, 'Recording')).toBeVisible();

  await doneButton(page).click();

  await expect(question(page, 'Recording')).toHaveCount(0);
  await expect(resumeButton(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save' })).toBeFocused();
});

test('a brew that is over is given up with "Discard" alone', async ({
  page,
}) => {
  await doneButton(page).click();
  await leaveBrewForm(page);
  const asked = question(page, 'Not saved yet');
  await expect(answer(page, 'Back to the brew')).toBeFocused();
  for (const dark of [false, true]) {
    await setDarkTheme(page, dark);
    await expectNoAxeViolations(page);
  }

  await answer(page, 'Back to the brew').click();
  await expect(asked).toHaveCount(0);
  await expect(resumeButton(page)).toBeVisible();

  await leaveBrewForm(page);
  await answer(page, 'Discard').click();
  await expect(asked).toHaveCount(0);
  await expect(forms(page)).toHaveCount(0);
});
