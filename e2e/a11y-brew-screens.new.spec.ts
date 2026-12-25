import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { expectScreenContract } from './support/a11y-contract';
import { setDarkTheme } from './support/axe';
import { pressHardwareBack } from './support/back-button';
import {
  connectMachine,
  openBaristaMode,
  startWithShots,
} from './support/baristamode';
import { showTab } from './support/beans';
import {
  brewAction,
  doneButton,
  expectBrewFormOpen,
  leaveBrewForm,
  openAddBrew,
  openFieldsTemplate,
  resumeButton,
  startBrew,
} from './support/brew-form';
import { startWithFirstBrew } from './support/first-brew';

/**
 * The screens of a brew that are built anew: the app opens them where it opened those before, and
 * they keep the contract of every screen from their first day on. So does the preview of the form.
 */
async function expectDialog(page: Page, heading: string): Promise<void> {
  await expectBrewFormOpen(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
  await expectScreenContract(page, { heading });
  await leaveBrewForm(page);
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

test('a new brew opens from the list, and "Close" leads there again', async ({
  page,
}) => {
  await startWithFirstBrew(page);

  await openAddBrew(page);

  await expectDialog(page, 'New brew');
});

test('a stored brew opens from its card, and "Close" leads there again', async ({
  page,
}) => {
  await startWithFirstBrew(page);

  await brewAction(page, 'Edit');

  await expectDialog(page, 'Edit brew');
});

test('the bar plays a brew: it starts, is done and can go on', async ({
  page,
}) => {
  await startWithFirstBrew(page);
  await openAddBrew(page);

  await startBrew(page);
  await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(0);
  await doneButton(page).click();

  await expect(resumeButton(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(1);
});

test('the back button of the phone and Escape close the form', async ({
  page,
}) => {
  await startWithFirstBrew(page);

  for (const leave of [
    () => page.keyboard.press('Escape'),
    () => pressHardwareBack(page),
  ]) {
    await openAddBrew(page);
    await leave();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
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

test('the preview of the fields draws this form, with a heading and a list for each card', async ({
  page,
}) => {
  await startWithFirstBrew(page);
  await openFieldsTemplate(page);

  await showTab(page.getByRole('tab', { name: 'Preview', exact: true }));

  const cards = ['Measuring', 'Result', 'Rating'];
  await expect(page.getByRole('heading', { level: 3 })).toHaveText(cards);
  for (const name of ['Preview · Template', ...cards]) {
    await expect(
      page.getByRole('list', { name, exact: true }).getByRole('listitem'),
    ).not.toHaveCount(0);
  }
  for (const dark of [false, true]) {
    await setDarkTheme(page, dark);
    await expectScreenContract(page, { heading: 'Template' });
  }
});
