import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { BEANS, createBeanDataSet, ROASTER_NORTH } from './support/bean-data';
import {
  BEAN_TEST_NOW,
  beanCard,
  beanCardHead,
  openBeansTab,
  startWithBeans,
} from './support/beans';
import { showFieldsTab } from './support/brew-form';
import { beanCardPreview, cardLevelGrip } from './support/card-levels';
import { FIRST_BREW_DATA } from './support/first-brew-data';
import { homeStartButton, SKIPPED_FIRST_RUN_DATA } from './support/first-run';
import { top } from './support/layout';
import { openFromProfile } from './support/profile';
import { seedDatabase } from './support/seed';
import { readStoredValue } from './support/stored-values';
import { toast, toastButton } from './support/toast';

/**
 * Profile › Fields › Bean › Card: each value of the bean card stands
 * in a view (compact, standard, detailed or not on the card). Only the name
 * is fixed; roaster, country, rest, rating and age keep their place on the
 * card, but their view can be chosen. Showing the page stores nothing.
 */

/** The section of a view, named by its heading. */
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

/** The stored card switches of the beans. */
async function cardSwitches(
  page: Page,
): Promise<Record<string, boolean> | undefined> {
  const [settings] =
    (await readStoredValue<
      { bean_visible_list_view_parameters?: Record<string, boolean> }[]
    >(page, 'SETTINGS')) ?? [];
  return settings?.bean_visible_list_view_parameters;
}

async function openBeanCard(page: Page): Promise<void> {
  await openFromProfile(page, 'Fields');
  await page.getByRole('button', { name: /^On the card/ }).click();
  await expect(
    page.getByRole('radio', { name: 'Card', exact: true }),
  ).toBeChecked();
  await expect(
    page.getByRole('heading', { name: 'What does the card show?' }),
  ).toBeVisible();
}

test('a fixed place has no handle but a view; the sheet works by keyboard and locks a full view', async ({
  page,
}) => {
  await startWithBeans(page);
  await openBeanCard(page);

  await expect(
    view(page, 'Standard').getByRole('heading'),
  ).toHaveAccessibleName('Standard, 3 of 6 values');
  // Roaster, country, rest, rating and age have a fixed place: no handle, but a view.
  await expect(row(page, 'Standard', 'Roaster')).toHaveAccessibleName(
    'Roaster, Fixed place · line below the name, From standard. Change level',
  );
  await expect(row(page, 'Compact', 'Bean age')).toHaveAccessibleName(
    'Bean age, Fixed place, From compact. Change level',
  );
  for (const key of [
    'roaster',
    'country',
    'weight',
    'rating',
    'roastingDate',
  ]) {
    await expect(cardLevelGrip(page, `bean-card-level-${key}`)).toHaveCount(0);
  }
  await expect(cardLevelGrip(page, 'bean-card-level-cost')).toHaveCount(1);

  // Keyboard: the arrow keys only move the choice, Escape closes without a change.
  const before = JSON.stringify(await cardSwitches(page));
  await row(page, 'Compact', 'Bean age').focus();
  await page.keyboard.press('Enter');
  const title = page.getByRole('heading', { name: 'Bean age', level: 1 });
  await expect(title).toBeVisible();
  // Below the title, the line of its row.
  await expect(
    page.getByRole('paragraph').filter({ hasText: /^\s*Fixed place\s*$/ }),
  ).toBeVisible();
  // A fixed place cannot move: no "Order" in its sheet.
  await expect(page.getByRole('group', { name: 'Order' })).toHaveCount(0);
  const choices = page.getByRole('radiogroup', { name: 'Show on the card' });
  const compact = choices.getByRole('radio', { name: /^From compact/ });
  await expect(compact).toBeChecked();
  await compact.focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Escape');
  await expect(title).toBeHidden();
  await expect(row(page, 'Compact', 'Bean age')).toBeVisible();
  expect(JSON.stringify(await cardSwitches(page))).toBe(before);

  // Space takes the choice and stores it; the sheet stays open.
  await row(page, 'Detailed', 'Cost').click();
  const costTitle = page.getByRole('heading', { name: 'Cost', level: 1 });
  await expect(costTitle).toBeVisible();
  const standard = choices.getByRole('radio', { name: /^From standard/ });
  await standard.focus();
  await page.keyboard.press('Space');
  await expect(standard).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(costTitle).toBeHidden();
  await expect(row(page, 'Standard', 'Cost')).toBeVisible();
  await expect(
    view(page, 'Standard').getByRole('heading'),
  ).toHaveAccessibleName('Standard, 4 of 6 values');
  await expect
    .poll(async () => cardSwitches(page))
    .toMatchObject({ cost: true });

  // Standard has six places of its own, beside the two of compact.
  for (const name of ['Region', 'Farm']) {
    await row(page, 'Detailed', name).click();
    const sheetTitle = page.getByRole('heading', { name, level: 1 });
    await expect(sheetTitle).toBeVisible();
    await choices.getByRole('radio', { name: /^From standard/ }).click();
    await page.keyboard.press('Escape');
    await expect(sheetTitle).toBeHidden();
    await expect(row(page, 'Standard', name)).toBeVisible();
  }
  await expect(
    view(page, 'Standard').getByRole('heading'),
  ).toHaveAccessibleName('Standard, 6 of 6 values, full');

  // A full view is locked with its count.
  await row(page, 'Detailed', 'Variety').click();
  const varietyTitle = page.getByRole('heading', {
    name: 'Variety',
    level: 1,
  });
  await expect(varietyTitle).toBeVisible();
  await expect(
    choices.getByRole('radio', { name: /^From standard/ }),
  ).toBeDisabled();
  await expect(page.getByText('Full, 6 of 6')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(varietyTitle).toBeHidden();
});

test('all of a view one level down, back with "Undo", and the bean card follows @date', async ({
  page,
}) => {
  await startWithBeans(page);
  // Compact as delivered: the age beside what is left.
  await expect(beanCardHead(page, BEANS.alpha)).toHaveAccessibleName(
    /, 10 days old, /,
  );
  await openBeanCard(page);

  const head = view(page, 'Standard').getByRole('heading');
  await view(page, 'Standard')
    .getByRole('button', {
      name: 'All of Standard one level down, to Detailed',
    })
    .click();
  await expect(head).toBeFocused();
  // The rest of the bag stands in compact as delivered and stays.
  await expect(toast(page, '3 values moved to Detailed')).toBeVisible();
  await expect(row(page, 'Detailed', 'Roaster')).toBeVisible();
  await toastButton(page, '3 values moved to Detailed', 'Undo').click();
  await expect(row(page, 'Standard', 'Roaster')).toBeVisible();
  await expect(head).toBeFocused();
  await expect(head).toHaveAccessibleName('Standard, 3 of 6 values');

  // The age off the card: the card of a bean follows.
  await row(page, 'Compact', 'Bean age').click();
  await page
    .getByRole('radiogroup', { name: 'Show on the card' })
    .getByRole('radio', { name: /^Not on the card/ })
    .click();
  await page.keyboard.press('Escape');
  await expect(row(page, 'Not on the card', 'Bean age')).toBeVisible();
  await openBeansTab(page);
  await expect(beanCardHead(page, BEANS.alpha)).not.toHaveAccessibleName(
    /days old/,
  );
  await expect(beanCard(page, BEANS.alpha)).not.toContainText('10 days old');
});

test('a stored card of more than six values in standard stays as it is and says so', async ({
  page,
}) => {
  // As every installation of before has it.
  await seedDatabase(page, {
    ...SKIPPED_FIRST_RUN_DATA,
    SETTINGS: FIRST_BREW_DATA.SETTINGS,
  });
  await page.goto('/');
  await expect(homeStartButton(page)).toBeVisible();
  const before = JSON.stringify(await cardSwitches(page));
  await openBeanCard(page);

  await expect(
    view(page, 'Standard').getByRole('heading'),
  ).toHaveAccessibleName('Standard, 7 values, room for 6');
  // Compact all one level down: standard has no room, so nothing moves and
  // a toast says why.
  await view(page, 'Compact')
    .getByRole('button', { name: 'All of Compact one level down, to Standard' })
    .click();
  await expect(
    toast(
      page,
      '“Standard” is full (7 of 6). New values only once fewer than 6 are in it.',
    ),
  ).toBeVisible();
  await expect(row(page, 'Compact', 'Bean age')).toBeVisible();
  await expect(
    view(page, 'Standard').getByRole('heading'),
  ).toHaveAccessibleName('Standard, 7 values, room for 6');
  // Showing the views and the preview stores nothing, also afterwards.
  await showFieldsTab(page, 'Form');
  await showFieldsTab(page, 'Card');
  await expect(view(page, 'Standard').getByRole('heading')).toBeVisible();
  expect(JSON.stringify(await cardSwitches(page))).toBe(before);
});

test('the preview shows a bean of the list in the chosen view, only to look at', async ({
  page,
}) => {
  await startWithBeans(page);
  await openBeanCard(page);

  const levels = page.getByRole('radiogroup', { name: 'Level of the preview' });
  await expect(levels.getByRole('radio', { name: 'Standard' })).toBeChecked();
  await expect(page.getByText(/the preview shows example values/)).toHaveCount(
    0,
  );
  // The bean brewed last, in standard with its roaster; the values are read in the views below.
  const card = beanCardPreview(page);
  await expect(card).toContainText(BEANS.alpha);
  await expect(card).toContainText(ROASTER_NORTH);
  await expect(card).toHaveJSProperty('inert', true);
  await levels.getByRole('radio', { name: 'Compact' }).click();
  await expect(levels.getByRole('radio', { name: 'Compact' })).toBeChecked();
  // Compact: the name, the age and the rest of the bag, no other value.
  await expect(card).toContainText('10 days old');
  await expect(card).not.toContainText(ROASTER_NORTH);
});

test('photo and notes that are stored off stay off until they are switched, each in its place', async ({
  page,
}) => {
  const [delivered] = createBeanDataSet({ now: BEAN_TEST_NOW }).SETTINGS;
  await startWithBeans(page, {
    settings: {
      bean_visible_list_view_parameters: {
        ...delivered.bean_visible_list_view_parameters,
        note: false,
        attachments: false,
      },
    },
  });
  const before = JSON.stringify(await cardSwitches(page));
  await openBeanCard(page);
  await page
    .getByRole('radiogroup', { name: 'Level of the preview' })
    .getByRole('radio', { name: 'Detailed' })
    .click();

  const extras = page.getByRole('group', { name: 'Always on the card' });
  const note = extras.getByRole('switch', { name: 'Notes' });
  const photo = extras.getByRole('switch', { name: 'Photo' });
  await expect(note).not.toBeChecked();
  await expect(photo).not.toBeChecked();
  expect(JSON.stringify(await cardSwitches(page))).toBe(before);
  const count = view(page, 'Standard').getByRole('heading');
  const counted = await count.getAttribute('aria-label');

  // The card above may grow: the switch stays under the finger.
  await note.scrollIntoViewIfNeeded();
  const at = await top(note);
  await note.click();
  await expect(note).toBeChecked();
  await expect.poll(async () => (await cardSwitches(page))?.note).toBe(true);
  await expect
    .poll(async () => Math.abs((await top(note)) - at))
    .toBeLessThanOrEqual(1);
  expect((await cardSwitches(page))?.attachments).toBe(false);
  await expect(count).toHaveAttribute('aria-label', counted!);
});
