import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { BEANS, ROASTER_NORTH } from './support/bean-data';
import {
  beanCard,
  beanCardHead,
  openBeansTab,
  startWithBeans,
} from './support/beans';
import { cardLevelGrip } from './support/card-levels';
import { FIRST_BREW_DATA } from './support/first-brew-data';
import { SKIPPED_FIRST_RUN_DATA } from './support/first-run';
import { openFromProfile } from './support/profile';
import { seedDatabase } from './support/seed';
import { readStoredValue } from './support/stored-values';
import { toast, toastButton } from './support/toast';

/**
 * Profile › Fields › Beans › On the card: each value of the bean card stands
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
    page.getByRole('heading', { name: 'Bean card', level: 1 }),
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

  // A full view is locked with its reason.
  await row(page, 'Detailed', 'Variety').click();
  const varietyTitle = page.getByRole('heading', {
    name: 'Variety',
    level: 1,
  });
  await expect(varietyTitle).toBeVisible();
  await expect(
    choices.getByRole('radio', { name: /^From standard/ }),
  ).toBeDisabled();
  await expect(
    page.getByText(
      '“Standard” is full (6 of 6). New values only once fewer than 6 are in it.',
    ),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(varietyTitle).toBeHidden();
});

test('all of a view one level down, back with "Undo", and the bean card follows @date', async ({
  page,
}) => {
  await startWithBeans(page);
  // Compact as delivered: the age below the name.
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
  await expect(page.getByRole('button', { name: 'New brew' })).toBeVisible();
  const before = JSON.stringify(await cardSwitches(page));
  await openBeanCard(page);

  await expect(
    view(page, 'Standard').getByRole('heading'),
  ).toHaveAccessibleName('Standard, 7 of 6 values, full');
  await expect(
    page.getByText(
      /^7 values are here, there is room for 6\. They were chosen before the limit and all stay\./,
    ),
  ).toBeVisible();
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
  ).toHaveAccessibleName('Standard, 7 of 6 values, full');
  // Showing the views and the preview stores nothing, also afterwards.
  const preview = page.getByRole('tab', { name: 'Preview', exact: true });
  await preview.focus();
  await page.keyboard.press('Enter');
  await expect(preview).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: 'Fields', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(view(page, 'Standard').getByRole('heading')).toBeVisible();
  expect(JSON.stringify(await cardSwitches(page))).toBe(before);
});

test('the preview shows a bean of the list in the chosen view', async ({
  page,
}) => {
  await startWithBeans(page);
  await openBeanCard(page);

  // The host of a tab takes the tap, so the tab is chosen by keyboard.
  const preview = page.getByRole('tab', { name: 'Preview', exact: true });
  await preview.focus();
  await page.keyboard.press('Enter');
  await expect(preview).toHaveAttribute('aria-selected', 'true');
  await expect(
    page.getByRole('heading', { name: 'Preview · only to look at' }),
  ).toBeVisible();
  const levels = page.getByRole('radiogroup', { name: 'Level of the preview' });
  await expect(levels.getByRole('radio', { name: 'Standard' })).toBeChecked();
  await expect(page.getByText(/the preview shows example values/)).toHaveCount(
    0,
  );
  // The bean brewed last, in standard with its roaster.
  const card = page
    .getByRole('button', { name: new RegExp(`^${BEANS.alpha} ?,`) })
    .filter({ visible: true });
  await expect(card).toHaveAccessibleName(new RegExp(`, ${ROASTER_NORTH}, `));
  await levels.getByRole('radio', { name: 'Compact' }).click();
  await expect(levels.getByRole('radio', { name: 'Compact' })).toBeChecked();
  // Compact: the name, the age and the rest of the bag, no other value.
  await expect(card).toHaveAccessibleName(
    // Chrome puts a space after the last word of the name.
    new RegExp(
      `^${BEANS.alpha} ?, 10 days old, Favourite, Remaining 213\\.5 of 250 grams$`,
    ),
  );
});
