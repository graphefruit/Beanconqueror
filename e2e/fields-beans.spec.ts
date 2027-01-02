import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { closeBeanPage, dialogsClosed, openAddBean } from './support/beans';
import { openFieldSheet, showFieldsTab } from './support/brew-form';
import { startWithSkippedFirstRun } from './support/first-run';
import { top } from './support/layout';
import { showScreen } from './support/navigation';
import { openFromProfile } from './support/profile';
import { readStoredValue } from './support/stored-values';
import { mainTabName } from './support/texts';
import { toast } from './support/toast';

/**
 * Profile › Fields › Bean › Form chooses the fields of the bean form, in its
 * sections. Each switch is stored at once and stays after a restart; the field
 * stays under the finger until the page opens again. The values of the bean
 * card stand in the other tab (bean-card-levels.spec.ts).
 */

async function storedFields(
  page: Page,
): Promise<Record<string, boolean> | undefined> {
  const [settings] =
    (await readStoredValue<
      { bean_manage_parameters?: Record<string, boolean> }[]
    >(page, 'SETTINGS')) ?? [];
  return settings?.bean_manage_parameters;
}

function field(page: Page, name: string) {
  return page.getByRole('switch', { name: `${name} in the form`, exact: true });
}

function heading(page: Page, name: string) {
  return page.getByRole('heading', { name, exact: true });
}

/** The list of the fields below the heading whose text starts with `section`. */
function section(page: Page, name: RegExp) {
  return page.getByRole('list', { name });
}

async function openBeanFields(page: Page): Promise<void> {
  await openFromProfile(page, 'Bean fields');
  // The way from the beans opens the page at their fields.
  await expect(page).toHaveURL(/\/home\/profile\/fields\?focus=fields\.beans$/);
  await page.getByRole('button', { name: /^In the form/ }).click();
  await expect(page.getByRole('switch').first()).toBeVisible();
}

const MORE = /^In “More fields”/;

test('a switched field stays in its place, is said and stored, and stands in its section once the page opens again', async ({
  page,
}) => {
  await startWithSkippedFirstRun(page);
  await openBeanFields(page);

  await expect(heading(page, 'Bean: 6 fields in the form')).toBeVisible();
  await expect(heading(page, 'In “More fields”: 10 fields')).toHaveCount(1);
  // What a bean needs is always in the form, and the photos stand beside the name: no switch.
  for (const name of [
    'Name',
    'Roaster',
    'Roast date',
    'Attachments / Photos',
  ]) {
    await expect(field(page, name)).toHaveCount(0);
  }
  await expect(page.getByText('always', { exact: true })).toHaveCount(4);
  await expect(page.getByText('next to the name')).toHaveCount(1);

  const buyDate = field(page, 'Buy date');
  await buyDate.scrollIntoViewIfNeeded();
  const before = await top(buyDate);
  await buyDate.click();
  await expect(buyDate).toBeChecked();
  await expect(toast(page, '“Buy date” is now in the form')).toBeVisible();
  await expect(buyDate).toBeFocused();
  expect(Math.abs((await top(buyDate)) - before)).toBeLessThanOrEqual(1);
  await expect(
    section(page, MORE).getByRole('switch', { name: 'Buy date in the form' }),
  ).toHaveCount(1);
  await expect(heading(page, 'In “More fields”: 9 fields')).toHaveCount(1);
  await expect.poll(async () => (await storedFields(page))?.buyDate).toBe(true);

  await page.getByRole('tab', { name: mainTabName('Beans') }).click();
  await openAddBean(page);
  // Switched on, the buy date stands in the card of the bag, not in "More fields".
  await expect(page.getByRole('group', { name: 'Buy date' })).toBeVisible();
  await closeBeanPage(page);
  await dialogsClosed(page);

  await page.reload();
  await openBeanFields(page);
  await expect(field(page, 'Buy date')).toBeChecked();
  await expect(
    section(page, /^Bean: 7/).getByRole('switch', {
      name: 'Buy date in the form',
    }),
  ).toHaveCount(1);
});

test('the search finds fields in every section and says when there is none', async ({
  page,
}) => {
  await startWithSkippedFirstRun(page);
  await openBeanFields(page);

  await page.getByRole('searchbox').fill('xyz');
  await expect(
    page.getByText('No field found for “xyz”.').first(),
  ).toBeVisible();
  await expect(page.getByRole('switch')).toHaveCount(0);
  await page.getByRole('searchbox').fill('co');
  await expect(heading(page, 'Bean: 1 field found')).toBeVisible();
  await expect(field(page, 'Opened on')).toHaveCount(0);
  await field(page, 'Cost').click();
  await expect(field(page, 'Cost')).not.toBeChecked();
  await expect(heading(page, 'Bean: 1 field found')).toBeVisible();
});

for (const { width, height, scale } of [
  { width: 320, height: 568, scale: 100 },
  { width: 390, height: 844, scale: 100 },
  { width: 390, height: 844, scale: 200 },
  { width: 1024, height: 768, scale: 100 },
]) {
  test(`the switch of the variety brings and takes its twelve values and stays under the finger at ${width} and ${scale} %`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await startWithSkippedFirstRun(page);
    await page.evaluate((percent) => {
      document.documentElement.style.fontSize = `${percent}%`;
    }, scale);
    await showScreen(page, '/home/profile/fields/beans/form');
    const variety = field(page, 'Variety information');
    await variety.scrollIntoViewIfNeeded();

    // Off and on where it stands, then once more from "More fields", below what it brings.
    for (const opened of [1, 2]) {
      for (const on of opened === 1 ? [false, true, false] : [true, false]) {
        // A trial click scrolls the switch clear of a message before it is measured.
        await variety.click({ trial: true });
        const before = await top(variety);
        await variety.click();
        await expect(variety).toBeChecked({ checked: on });
        await expect(field(page, 'Farm')).toHaveCount(on ? 1 : 0);
        await expect
          .poll(async () => Math.abs((await top(variety)) - before))
          .toBeLessThanOrEqual(1);
      }
      await showFieldsTab(page, 'Card');
      await showFieldsTab(page, 'Form');
      await variety.scrollIntoViewIfNeeded();
    }
  });
}

test('the sheet of a field says what goes with it, keeps its switch in place and leads to the card', async ({
  page,
}) => {
  await startWithSkippedFirstRun(page);
  await openBeanFields(page);
  await openFieldSheet(page, 'Opened on');

  // Ionic slots the sheet into the dialog: the page is its scope.
  const inForm = page.getByRole('switch', {
    name: 'In the form',
    exact: true,
  });
  await expect(inForm).not.toBeChecked();
  await expect(inForm).toHaveAccessibleDescription(
    'Switched off, it is in “More fields”.',
  );
  await expect(
    page.getByRole('heading', { name: 'Only when on' }),
  ).toBeVisible();
  // A trial click waits until the sheet has slid in.
  await inForm.click({ trial: true });
  const before = await top(inForm);
  for (const on of [true, false, true]) {
    await inForm.click();
    await expect(inForm).toBeChecked({ checked: on });
    expect(Math.abs((await top(inForm)) - before)).toBeLessThanOrEqual(1);
  }
  await expect(
    page.getByRole('heading', { name: 'When on, also' }),
  ).toBeVisible();
  await expect(page.getByRole('listitem')).toHaveText([
    'Set by the first brew',
    'The bean list can be sorted by it',
  ]);

  await page.getByRole('button', { name: /^On the card/ }).click();
  const choices = page.getByRole('radiogroup', { name: 'Show on the card' });
  await expect(choices).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Opened on/ })).toBeFocused();
});
