import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { openCardViews } from './support/card-level';
import {
  createPreparationDataSet,
  PREPARATIONS,
  startAppWith,
} from './support/preparations';
import { toast, toastButton } from './support/toast';

/**
 * Views of the brew card: the template and every method; a method opens its
 * fields at the tab "Card", where each value stands in a view (compact,
 * standard, detailed or not on the card). The espresso machine follows the
 * template, so its first change takes own fields, which "Undo" takes back.
 */

const ESPRESSO = PREPARATIONS.espresso;
const OWN_FIELDS = `Own fields created for ${ESPRESSO}`;

/** The values of the template on the card; all others are off it. */
const ON_THE_CARD = [
  'rating',
  'grind_weight',
  'brew_beverage_quantity',
  'brew_time',
  'grind_size',
];

/** The data set with the card of the template as `ON_THE_CARD` says. */
function dataSet(): object {
  const data = createPreparationDataSet();
  const [settings] = data.SETTINGS as unknown as Record<string, unknown>[];
  const card = (settings['visible_list_view_parameters'] ?? {}) as Record<
    string,
    boolean
  >;
  return {
    ...data,
    SETTINGS: [
      {
        ...settings,
        visible_list_view_parameters: Object.fromEntries(
          [...new Set([...Object.keys(card), ...ON_THE_CARD])].map((key) => [
            key,
            ON_THE_CARD.includes(key),
          ]),
        ),
      },
    ],
  };
}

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

function method(page: Page, name: string): Locator {
  return page.getByRole('button', { name: new RegExp(`^${name} `) });
}

async function openViews(page: Page): Promise<void> {
  await startAppWith(page, dataSet());
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
  await openCardViews(page);
  await expect(
    page.getByRole('heading', { name: 'Views', level: 1 }),
  ).toBeVisible();
}

/** Opens the fields of a method by keyboard, at the tab "Card". */
async function openMethod(page: Page, name: string): Promise<void> {
  await method(page, name).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
  await expect(
    page.getByRole('tab', { name: 'Card', exact: true }),
  ).toHaveAttribute('aria-selected', 'true');
}

test('the views list the template and every method with its fields', async ({
  page,
}) => {
  await openViews(page);

  await expect(
    page.getByRole('button', { name: /^Template / }),
  ).toHaveAccessibleName(
    `Template Applies to ${ESPRESSO} and ${PREPARATIONS.v60}`,
  );
  await expect(method(page, ESPRESSO)).toHaveAccessibleName(
    `${ESPRESSO} As the template`,
  );
  await expect(method(page, PREPARATIONS.jebena)).toHaveAccessibleName(
    `${PREPARATIONS.jebena} Own fields · no brew yet`,
  );
});

test('a method at its card by keyboard: a view per value, own fields with the first change, one level down with "Undo", stored', async ({
  page,
}) => {
  await openViews(page);
  await openMethod(page, ESPRESSO);
  const follows = page.getByText(
    `As the template. A change creates own fields for ${ESPRESSO}.`,
  );
  await expect(follows).toBeVisible();
  await expect(
    view(page, 'Standard').getByRole('heading'),
  ).toHaveAccessibleName('Standard, 5 of 6 values');

  // The arrow keys only move the choice; Escape closes without a change.
  await row(page, 'Standard', 'Brew time').focus();
  await page.keyboard.press('Enter');
  const title = page.getByRole('heading', { name: 'Brew time', level: 1 });
  await expect(title).toBeVisible();
  const choices = page.getByRole('radiogroup', { name: 'Show on the card' });
  const standard = choices.getByRole('radio', { name: /^From standard/ });
  const detailed = choices.getByRole('radio', { name: /^Only in detailed/ });
  await expect(standard).toBeChecked();
  await standard.focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Escape');
  await expect(title).toBeHidden();
  await expect(toast(page, OWN_FIELDS)).toHaveCount(0);
  await expect(row(page, 'Standard', 'Brew time')).toBeVisible();

  // Space takes the choice: the first change takes own fields, "Undo" takes
  // both back. Escape closes the sheet only once the toast is gone (Ionic
  // gives it the key).
  await row(page, 'Standard', 'Brew time').focus();
  await page.keyboard.press('Enter');
  await standard.focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  await expect(toast(page, OWN_FIELDS)).toBeVisible();
  await expect(detailed).toBeChecked();
  await expect(follows).toBeHidden();
  await toastButton(page, OWN_FIELDS, 'Undo').click();
  await expect(standard).toBeChecked();
  // Escape reaches the sheet once the toast is gone.
  await expect(toast(page, OWN_FIELDS)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(title).toBeHidden();
  await expect(row(page, 'Standard', 'Brew time')).toBeVisible();
  await expect(follows).toBeVisible();

  // Own fields again, by Enter this time.
  await row(page, 'Standard', 'Brew time').focus();
  await page.keyboard.press('Enter');
  await standard.focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await toastButton(page, OWN_FIELDS, 'Close').click();
  await expect(toast(page, OWN_FIELDS)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(title).toBeHidden();
  await expect(row(page, 'Detailed', 'Brew time')).toBeVisible();

  // All of standard one level down, and back with "Undo".
  const head = view(page, 'Standard').getByRole('heading');
  await view(page, 'Standard')
    .getByRole('button', {
      name: 'All of Standard one level down, to Detailed',
    })
    .focus();
  await page.keyboard.press('Enter');
  await expect(head).toBeFocused();
  // Dose and beverage are the compact view as delivered: standard holds
  // the rating and one more value.
  const moved = '2 values moved to Detailed';
  await expect(toast(page, moved)).toBeVisible();
  await expect(row(page, 'Detailed', 'Rating')).toBeVisible();
  await expect(row(page, 'Standard', 'Rating')).toHaveCount(0);
  await expect(row(page, 'Compact', 'Dose')).toBeVisible();
  await toastButton(page, moved, 'Undo').click();
  await expect(row(page, 'Standard', 'Rating')).toBeVisible();
  await expect(head).toBeFocused();

  // Stored: opened again, the method has its own fields and its views.
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(method(page, ESPRESSO)).toHaveAccessibleName(
    `${ESPRESSO} Own fields`,
  );
  await openMethod(page, ESPRESSO);
  await expect(row(page, 'Detailed', 'Brew time')).toBeVisible();
  await expect(row(page, 'Standard', 'Rating')).toBeVisible();
  await expect(row(page, 'Compact', 'Dose')).toBeVisible();
});

test('a value off in the form counts in its view and moves with "All one level down"', async ({
  page,
}) => {
  // The jebena has own fields: the card of the template, the grind off in the form.
  const data = dataSet() as ReturnType<typeof createPreparationDataSet>;
  const [settings] = data.SETTINGS as unknown as Record<string, object>[];
  await startAppWith(page, {
    ...data,
    PREPARATION: data.PREPARATION.map((preparation) =>
      preparation.name === PREPARATIONS.jebena
        ? {
            ...preparation,
            manage_parameters: {
              ...settings['manage_parameters'],
              grind_size: false,
            },
            visible_list_view_parameters:
              settings['visible_list_view_parameters'],
          }
        : preparation,
    ),
  });
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
  await openCardViews(page);
  await openMethod(page, PREPARATIONS.jebena);

  // Grey and not on the card, it still takes its place in standard.
  const head = view(page, 'Standard').getByRole('heading');
  await expect(head).toHaveAccessibleName('Standard, 5 of 6 values');
  await expect(row(page, 'Standard', 'Grind Setting')).toHaveAccessibleName(
    /^Grind Setting, Off in the form – not shown, /,
  );

  await view(page, 'Standard')
    .getByRole('button', {
      name: 'All of Standard one level down, to Detailed',
    })
    .click();
  const moved = '4 values moved to Detailed';
  await expect(toast(page, moved)).toBeVisible();
  await expect(row(page, 'Detailed', 'Grind Setting')).toBeVisible();
  await expect(head).toHaveAccessibleName('Standard, 1 of 6 values');

  await toastButton(page, moved, 'Undo').click();
  await expect(row(page, 'Standard', 'Grind Setting')).toBeVisible();
  await expect(head).toHaveAccessibleName('Standard, 5 of 6 values');
});
