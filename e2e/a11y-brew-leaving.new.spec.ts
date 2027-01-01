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
import { toast, toastButton, toastEdge } from './support/toast';

/**
 * Nothing of a brew is lost without a question, whichever way somebody leaves its form. The
 * question is a dialog of its own: it has the focus, and "Back" closes it alone.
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

async function expectNoFault(page: Page): Promise<void> {
  for (const dark of [false, true]) {
    await setDarkTheme(page, dark);
    await expectNoAxeViolations(page);
  }
}

test.beforeEach(async ({ page }) => {
  await startWithFirstBrew(page);
  await openAddBrew(page);
});

test.describe('a brew that was begun', () => {
  const dose = (page: Page) => page.getByRole('textbox', { name: /^Dose\b/ });
  /** The line under the title, which leads to where the values come from. */
  const draftLine = (page: Page) =>
    page.getByRole('button', { name: /^Draft from / });

  for (const [way, leave] of Object.entries(WAYS)) {
    test(`waits as the draft after ${way}, and "New brew" goes on with it`, async ({
      page,
    }) => {
      // The field is not left yet.
      await dose(page).fill('19');
      await leave(page);
      await expect(question(page, 'Leave this brew?')).toBeVisible();
      await expect(answer(page, 'Keep draft')).toBeFocused();
      await answer(page, 'Keep draft').click();
      await expect(forms(page)).toHaveCount(0);
      await expect(toast(page, 'Draft kept')).toBeVisible();

      await openAddBrew(page);

      await expect(toast(page, 'Draft kept')).toHaveCount(0);
      await expect(dose(page)).toHaveValue('19');
      await expect(draftLine(page)).toBeVisible();
    });
  }

  test('comes back with "Undo" once it was discarded', async ({ page }) => {
    await dose(page).fill('19');
    await leaveBrewForm(page);
    await expect(answer(page, 'Keep draft')).toBeFocused();
    await expectNoFault(page);
    await answer(page, 'Discard').click();
    await expect(forms(page)).toHaveCount(0);

    await toastButton(page, 'Draft discarded', 'Undo').click();
    await expect(toast(page, 'Draft is back')).toBeVisible();

    await openAddBrew(page);
    await expect(dose(page)).toHaveValue('19');
  });

  test('is spoken of in one place, whose keys give the focus back', async ({
    page,
  }) => {
    const newBrew = page.getByRole('button', { name: 'New brew' });
    await dose(page).fill('19');
    await leaveBrewForm(page);
    await answer(page, 'Keep draft').click();
    await expect(newBrew).toBeFocused();
    const edge = await toastEdge(page, 'Draft kept');

    await toastButton(page, 'Draft kept', 'Discard').press('Enter');
    await expect(newBrew).toBeFocused();
    expect(await toastEdge(page, 'Draft discarded')).toBe(edge);

    await toastButton(page, 'Draft discarded', 'Undo').press('Enter');
    await expect(newBrew).toBeFocused();
    await expect(toast(page, 'Draft is back')).toBeVisible();
    expect(await toastEdge(page, 'Draft is back')).toBe(edge);
  });

  test('waits no more once all of it was taken out again', async ({ page }) => {
    const before = await dose(page).inputValue();
    await dose(page).fill('19');
    await leaveBrewForm(page);
    await answer(page, 'Keep draft').click();
    await openAddBrew(page);
    await expect(draftLine(page)).toBeVisible();

    await dose(page).fill(before);
    await leaveBrewForm(page);
    await expect(forms(page)).toHaveCount(0);
    await expect(toast(page, 'Draft kept')).toHaveCount(0);

    await openAddBrew(page);
    await expect(dose(page)).toHaveValue(before);
    await expect(draftLine(page)).toHaveCount(0);
  });
});

test.describe('a brew that was recorded', () => {
  test.beforeEach(({ page }) => startBrew(page));

  for (const [way, leave] of Object.entries(WAYS)) {
    test(`is asked for while it runs, after ${way}, and goes on`, async ({
      page,
    }) => {
      await leave(page);

      const goOn = answer(page, 'Keep recording');
      await expect(goOn).toBeFocused();
      await expect(goOn).toHaveAccessibleDescription(
        'Leaving ends the recording, and its curve is lost.',
      );
      await expect(question(page, 'Still recording')).toBeVisible();
      await goOn.click();
      await expect(question(page, 'Still recording')).toHaveCount(0);
      await expect(doneButton(page)).toBeVisible();
      await expect(forms(page)).toHaveCount(1);
    });
  }

  test('stays where "Back" and Escape close the question', async ({ page }) => {
    for (const close of [
      () => pressHardwareBack(page),
      () => page.keyboard.press('Escape'),
    ]) {
      await leaveBrewForm(page);
      await expect(answer(page, 'Keep recording')).toBeFocused();
      await close();
      await expect(question(page, 'Still recording')).toHaveCount(0);
      await expect(doneButton(page)).toBeVisible();
    }
  });

  test('can be ended beside the question, which goes then', async ({
    page,
  }) => {
    await leaveBrewForm(page);
    await expect(question(page, 'Still recording')).toBeVisible();

    await doneButton(page).click();

    await expect(question(page, 'Still recording')).toHaveCount(0);
    await expect(resumeButton(page)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save' })).toBeFocused();
  });

  test('is given up with "Discard" alone once it is over', async ({ page }) => {
    await doneButton(page).click();
    await leaveBrewForm(page);
    await expect(question(page, 'Brew not saved yet')).toBeVisible();
    await expect(answer(page, 'Save')).toBeFocused();
    await expectNoFault(page);

    await answer(page, 'Back to the brew').click();
    await expect(question(page, 'Brew not saved yet')).toHaveCount(0);
    await expect(resumeButton(page)).toBeVisible();

    await leaveBrewForm(page);
    await answer(page, 'Discard').click();
    await expect(forms(page)).toHaveCount(0);
    await expect(toast(page, 'Draft discarded')).toHaveCount(0);
  });
});
