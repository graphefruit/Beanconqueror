import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { showScreen } from './support/navigation';
import { PREPARATIONS, startAppWith } from './support/preparations';
import { toast, toastButton } from './support/toast';

/**
 * Views of the brew card: the template and every method; a method opens its
 * fields at the tab "Card", where each value stands in a view (compact,
 * standard, detailed or not on the card). The espresso machine follows the
 * template, so its first change takes own fields, which "Undo" takes back.
 */

const ESPRESSO = PREPARATIONS.espresso;
const OWN_FIELDS = `Own fields created for ${ESPRESSO}`;

/**
 * The section of a view, named by its heading. Ionic slots the content of a
 * dialog, so it is found from the page.
 */
function view(page: Page, name: string): Locator {
  return page.getByRole('region').filter({
    has: page.getByRole('heading', { name: new RegExp(`^${name},`) }),
  });
}

/** The row of a value in a view. */
function row(page: Page, viewName: string, name: string): Locator {
  return view(page, viewName).getByRole('button', {
    name: new RegExp(`^${name},`),
  });
}

async function openViews(page: Page): Promise<void> {
  await startAppWith(page);
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
  // The sheet "View" of the brew list leads here.
  await showScreen(page, '/home/brews/card-views');
  await expect(
    page.getByRole('heading', { name: 'Views', level: 1 }),
  ).toBeVisible();
}

test('the views list the template and every method with its fields', async ({
  page,
}) => {
  await openViews(page);

  await expect(
    page.getByRole('button', { name: /^Template / }),
  ).toHaveAccessibleName(
    `Template Applies to ${ESPRESSO}, ${PREPARATIONS.v60}`,
  );
  await expect(
    page.getByRole('button', { name: new RegExp(`^${ESPRESSO} `) }),
  ).toHaveAccessibleName(`${ESPRESSO} As the template`);
  await expect(
    page.getByRole('button', { name: new RegExp(`^${PREPARATIONS.jebena} `) }),
  ).toHaveAccessibleName(`${PREPARATIONS.jebena} Own fields · no brew yet`);
});

test('a method at its card: a view per value, one level down with "Undo", own fields with the first change, by keyboard', async ({
  page,
}) => {
  await openViews(page);
  await page.getByRole('button', { name: new RegExp(`^${ESPRESSO} `) }).click();

  await expect(
    page.getByRole('tab', { name: 'Card', exact: true }),
  ).toHaveAttribute('aria-selected', 'true');
  const follows = page.getByText(
    `As the template. A change creates own fields for ${ESPRESSO}.`,
  );
  await expect(follows).toBeVisible();
  await expect(
    view(page, 'Standard').getByRole('heading'),
  ).toHaveAccessibleName(/^Standard, \d+ of 6 values/);

  // Keyboard: the arrow keys only move the choice, Escape closes without a change.
  await row(page, 'Standard', 'Brew time').focus();
  await page.keyboard.press('Enter');
  const title = page.getByRole('heading', { name: 'Brew time', level: 1 });
  await expect(title).toBeVisible();
  const choices = page.getByRole('radiogroup', { name: 'Show on the card' });
  const standard = choices.getByRole('radio', { name: /^From standard/ });
  await expect(standard).toBeChecked();
  await standard.focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Escape');
  await expect(title).toBeHidden();
  await expect(toast(page, OWN_FIELDS)).toHaveCount(0);
  await expect(row(page, 'Standard', 'Brew time')).toBeVisible();

  // Space takes the choice: the first change takes own fields, "Undo" takes both back.
  // Escape closes the sheet only once the toast is gone (Ionic gives it the key).
  await row(page, 'Standard', 'Brew time').click();
  const detailed = choices.getByRole('radio', { name: /^Only in detailed/ });
  await detailed.focus();
  await page.keyboard.press('Space');
  await expect(toast(page, OWN_FIELDS)).toBeVisible();
  await expect(detailed).toBeChecked();
  await expect(follows).toBeHidden();
  await toastButton(page, OWN_FIELDS, 'Undo').click();
  await expect(standard).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(title).toBeHidden();
  await expect(row(page, 'Standard', 'Brew time')).toBeVisible();
  await expect(follows).toBeVisible();

  // Own fields again, then all of standard one level down, and back.
  await row(page, 'Standard', 'Brew time').click();
  await detailed.click();
  await toastButton(page, OWN_FIELDS, 'Close').click();
  // Back in the sheet, as the focus is after the toast for a keyboard.
  await title.focus();
  await page.keyboard.press('Escape');
  await expect(title).toBeHidden();
  await expect(row(page, 'Detailed', 'Brew time')).toBeVisible();

  const head = view(page, 'Standard').getByRole('heading');
  await view(page, 'Standard')
    .getByRole('button', {
      name: 'All of Standard one level down, to Detailed',
    })
    .click();
  await expect(head).toBeFocused();
  await expect(toast(page, 'moved to Detailed')).toBeVisible();
  // Out of the form stays in its view.
  await expect(row(page, 'Detailed', 'Dose')).toBeVisible();
  await expect(row(page, 'Standard', 'Dose')).toHaveCount(0);
  await toastButton(page, 'moved to Detailed', 'Undo').click();
  await expect(row(page, 'Standard', 'Dose')).toBeVisible();
  await expect(head).toBeFocused();
  await expect(row(page, 'Standard', 'Dose')).toBeVisible();
  await expect(row(page, 'Detailed', 'Brew time')).toBeVisible();
});
