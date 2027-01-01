import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import {
  brewMethod,
  leaveBrewForm,
  openAddBrew,
  setParameter,
  showFieldsTab,
} from './support/brew-form';
import { brewCards, openBrewCard } from './support/brew-list';
import { openCardViews } from './support/card-level';
import {
  createPreparationDataSet,
  PREPARATIONS,
  startAppWith,
} from './support/preparations';
import { toast, toastButton, toastRunsOut } from './support/toast';

/**
 * Views of the brew card: the template and every method; a method opens its
 * fields at the tab "Card", where each value stands in a view (compact,
 * standard, detailed or not on the card). The espresso machine follows the
 * template, so its first change takes own fields, which "Undo" takes back.
 * What the template sets for all shows in the list and in a new brew.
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
  await expect(
    page.getByRole('heading', { level: 1, name: 'Home', exact: true }),
  ).toBeVisible();
  await openCardViews(page);
  await expect(
    page.getByRole('heading', { name: 'Views', level: 1 }),
  ).toBeVisible();
}

/** Opens the fields of a method by keyboard, at the tab "Card". */
async function openMethod(page: Page, name: string): Promise<void> {
  await method(page, name).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible();
  await expect(
    page.getByRole('radio', { name: 'Card', exact: true }),
  ).toBeChecked();
}

test('the views list the template and every method with how full its card is', async ({
  page,
}) => {
  await openViews(page);

  await expect(
    page.getByRole('button', { name: /^Template / }),
  ).toHaveAccessibleName(
    `Template Applies to ${ESPRESSO} and ${PREPARATIONS.v60}`,
  );
  await expect(method(page, ESPRESSO)).toHaveAccessibleName(
    `${ESPRESSO} Standard 3 of 6`,
  );
  await expect(method(page, PREPARATIONS.jebena)).toHaveAccessibleName(
    `${PREPARATIONS.jebena} Standard: 9 values, room for 6 · no brew yet`,
  );
  for (const [group, count] of [
    ['As the template', '2 methods'],
    ['Own fields', '1 method'],
  ]) {
    await expect(
      page.getByRole('heading', { name: `${group}: ${count}`, level: 2 }),
    ).toBeVisible();
  }
});

test('a method at its card by keyboard: a view per value, own fields with the first change, one level down with "Undo", stored', async ({
  page,
}) => {
  await openViews(page);
  await openMethod(page, ESPRESSO);
  const follows = page.getByText(
    `A change creates own fields for ${ESPRESSO}.`,
  );
  await expect(follows).toBeVisible();
  await expect(
    view(page, 'Standard').getByRole('heading'),
  ).toHaveAccessibleName('Standard, 3 of 6 values');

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

  // Space takes the choice and leaves the sheet open; the first change takes own
  // fields, which is said once it is closed, and "Undo" takes both back.
  await row(page, 'Standard', 'Brew time').focus();
  await page.keyboard.press('Enter');
  await standard.focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  await expect(detailed).toBeChecked();
  await expect(toast(page, OWN_FIELDS)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(title).toBeHidden();
  await expect(toast(page, OWN_FIELDS)).toBeVisible();
  await expect(follows).toBeHidden();
  await toastButton(page, OWN_FIELDS, 'Undo').click();
  await expect(row(page, 'Standard', 'Brew time')).toBeVisible();
  await expect(follows).toBeVisible();
  await expect(toast(page, OWN_FIELDS)).toHaveCount(0);

  // Own fields again, by Enter this time.
  await row(page, 'Standard', 'Brew time').focus();
  await page.keyboard.press('Enter');
  await standard.focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(detailed).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(title).toBeHidden();
  await toastRunsOut(page, OWN_FIELDS);
  await expect(toast(page, OWN_FIELDS)).toHaveCount(0);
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
  await expect(
    page.getByRole('heading', { name: 'Own fields: 2 methods', level: 2 }),
  ).toBeVisible();
  await openMethod(page, ESPRESSO);
  await expect(row(page, 'Detailed', 'Brew time')).toBeVisible();
  await expect(row(page, 'Standard', 'Rating')).toBeVisible();
  await expect(row(page, 'Compact', 'Dose')).toBeVisible();
});

/** The card of the Flair: dose and beverage in compact, four more in standard. */
const FLAIR_CARD = [
  'grind_weight',
  'brew_beverage_quantity',
  'brew_time',
  'mill',
  'coffee_first_drip_time',
  'pressure_profile',
];

test('a lever machine with its four standard values switched off in the form counts and moves exactly the rows it lists', async ({
  page,
}) => {
  // The Jebena as a Flair with own fields, all in the form at first.
  const data = dataSet() as ReturnType<typeof createPreparationDataSet>;
  const [settings] = data.SETTINGS as unknown as Record<string, object>[];
  const card = settings['visible_list_view_parameters'] as Record<
    string,
    boolean
  >;
  await startAppWith(page, {
    ...data,
    PREPARATION: data.PREPARATION.map((preparation) =>
      preparation.name === PREPARATIONS.jebena
        ? {
            ...preparation,
            name: 'Flair',
            type: 'FLAIR',
            style_type: 'ESPRESSO',
            manage_parameters: {
              ...settings['manage_parameters'],
              ...Object.fromEntries(FLAIR_CARD.map((key) => [key, true])),
            },
            visible_list_view_parameters: Object.fromEntries(
              [...new Set([...Object.keys(card), ...FLAIR_CARD])].map((key) => [
                key,
                FLAIR_CARD.includes(key),
              ]),
            ),
          }
        : preparation,
    ),
  });
  await expect(
    page.getByRole('heading', { level: 1, name: 'Home', exact: true }),
  ).toBeVisible();
  await openCardViews(page);
  await openMethod(page, 'Flair');

  // As the user did: four fields out of the form in the tab "Form".
  await showFieldsTab(page, 'Form');
  for (const name of ['Brew time', 'Grinder', 'First drip', 'Brew profile']) {
    const inForm = page.getByRole('switch', {
      name: new RegExp(`^${name}( / [^,]+)? in the form$`),
    });
    await inForm.click();
    await expect(inForm).not.toBeChecked();
  }
  await showFieldsTab(page, 'Card');

  // Standard names exactly its four rows, all grey, of its own six; compact
  // has its own two.
  const standard = view(page, 'Standard');
  const head = standard.getByRole('heading');
  await expect(head).toHaveAccessibleName('Standard, 4 of 6 values');
  const rows = standard.getByRole('listitem');
  await expect(rows).toHaveCount(4);
  await expect(standard.getByText('Off in the form – not shown')).toHaveCount(
    4,
  );

  await standard
    .getByRole('button', {
      name: 'All of Standard one level down, to Detailed',
    })
    .click();
  const moved = '4 values moved to Detailed';
  await expect(toast(page, moved)).toBeVisible();
  await expect(head).toHaveAccessibleName('Standard, 0 of 6 values');
  await expect(rows).toHaveCount(0);
  await expect(standard.getByText('No value yet.')).toBeVisible();
  await expect(row(page, 'Detailed', 'Grinder')).toBeVisible();

  await toastButton(page, moved, 'Undo').click();
  await expect(rows).toHaveCount(4);
  await expect(head).toHaveAccessibleName('Standard, 4 of 6 values');

  // Compact all one level down fills standard to its limit, not over it.
  await view(page, 'Compact')
    .getByRole('button', { name: 'All of Compact one level down, to Standard' })
    .click();
  const down = '2 values moved to Standard';
  await expect(toast(page, down)).toBeVisible();
  await expect(head).toHaveAccessibleName('Standard, 6 of 6 values, full');
  await expect(view(page, 'Compact').getByText('No value yet.')).toBeVisible();
  await toastButton(page, down, 'Undo').click();
  await expect(head).toHaveAccessibleName('Standard, 4 of 6 values');
  await expect(row(page, 'Compact', 'Dose')).toBeVisible();
});

/** Opens the template from the views of the card. */
async function openTemplate(page: Page): Promise<void> {
  await openCardViews(page);
  await page.getByRole('button', { name: /^Template / }).click();
  await expect(
    page.getByRole('heading', { name: 'Template', exact: true, level: 2 }),
  ).toBeVisible();
}

/** From the template over the views back to the list of the brews. */
async function backToList(page: Page): Promise<void> {
  for (const url of [/\/card-views$/, /\/home\/brews$/]) {
    await page
      .getByRole('button', { name: 'Back', exact: true })
      .last()
      .click();
    await expect(page).toHaveURL(url);
  }
}

test('the note switched on for the card shows on an open card and takes no place of a view', async ({
  page,
}) => {
  const data = dataSet() as ReturnType<typeof createPreparationDataSet>;
  await startAppWith(page, {
    ...data,
    BREWS: data.BREWS.map((brew) => ({ ...brew, note: 'Sweet and clear' })),
  });
  await openTemplate(page);
  const head = view(page, 'Standard').getByRole('heading');
  const count = (await head.getAttribute('aria-label'))!;
  const note = page.getByRole('switch', { name: 'Notes', exact: true });
  await expect(note).not.toBeChecked();

  await note.click();
  await expect(note).toBeChecked();
  await expect(head).toHaveAccessibleName(count);
  await backToList(page);

  const card = brewCards(page).first();
  await openBrewCard(card);
  await expect(card.getByText('Sweet and clear')).toBeVisible();
});

test('a new brew begins with the first method of the list where the one used last is switched off', async ({
  page,
}) => {
  // By name the unused Jebena comes first; the last brew was an espresso.
  const byName = { sort_after: 'NAME', sort_order: 'ASCENDING' };
  await startAppWith(
    page,
    createPreparationDataSet({
      preparation_sort: { OPEN: byName, ARCHIVED: byName },
    }),
  );
  for (const [usedLast, name] of [
    [false, PREPARATIONS.jebena],
    [true, ESPRESSO],
  ] as const) {
    await openTemplate(page);
    await showFieldsTab(page, 'Prefill');
    await setParameter(page, 'Start a new brew with the last values', true);
    await setParameter(page, 'Start with the method used last', usedLast);
    await backToList(page);

    await openAddBrew(page);
    await expect(brewMethod(page, name)).toBeVisible();
    await leaveBrewForm(page);
  }
});
