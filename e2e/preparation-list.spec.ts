import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { beanCardValue, dialogsClosed, showTab } from './support/beans';
import { headingOutline } from './support/headings';
import {
  createPreparationDataSet,
  openPreparationPage,
  preparationCard,
  preparationCards,
  preparationNames,
  PREPARATIONS,
  preparationSegment,
  startWithPreparations,
  storedPreparationSettings,
} from './support/preparations';

/**
 * Characterization of the page of the preparation methods as it works today: the tabs "Current"
 * and "Archive", the order of the cards (as stored unless a sort is chosen), what a card shows,
 * the search and the sort.
 */

const UNSORTED = { sort_after: 'UNKNOWN', sort_order: 'UNKNOWN' };

async function searchPreparations(page: Page, text: string): Promise<void> {
  const search = page.getByRole('searchbox', {
    name: 'Search preparation methods',
  });
  await search.fill(text);
  // The list is filtered 750 ms after the last key and once more when the field is left.
  await search.blur();
}

const sortButton = (page: Page) =>
  page.getByRole('button', { name: /^Sort preparations/ });

/** Opens the sort sheet, picks an order and a field (if given) and applies it. */
async function sortBy(
  page: Page,
  choice: { order?: 'Ascending' | 'Descending'; after?: string },
): Promise<void> {
  await sortButton(page).click();
  await page.getByRole('button', { name: 'Apply filter' }).click({
    trial: true,
  });
  if (choice.order) {
    await page.locator('app-preparation-sort').getByText(choice.order).click();
  }
  if (choice.after) {
    await page.locator('app-preparation-sort').getByText(choice.after).click();
  }
  await page.getByRole('button', { name: 'Apply filter' }).click();
  await dialogsClosed(page);
}

test('the page lists the current methods in their stored order with their use', async ({
  page,
}) => {
  await startWithPreparations(page);

  await expect(preparationSegment(page, 'Current')).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(preparationSegment(page, 'Current')).toHaveAccessibleName(
    'Current, 3 in total',
  );
  await expect(preparationSegment(page, 'Archive')).toHaveAccessibleName(
    'Archive, 1 in total',
  );
  // Neither by name nor by language: as stored.
  await expect
    .poll(() => preparationNames(page))
    .toEqual([PREPARATIONS.v60, PREPARATIONS.espresso, PREPARATIONS.jebena]);
  expect(
    (await headingOutline(page)).filter(({ level }) => level <= 2),
  ).toEqual(
    expect.arrayContaining([
      { level: 1, name: 'Methods' },
      { level: 2, name: PREPARATIONS.v60 },
      { level: 2, name: PREPARATIONS.espresso },
      { level: 2, name: PREPARATIONS.jebena },
    ]),
  );

  const values = (name: string) => {
    const card = preparationCard(page, name);
    return Promise.all(
      ['Brews', 'Grams brewed', 'Coffee drunk', 'Beans consumed'].map(
        async (label) => (await beanCardValue(card, label).innerText()).trim(),
      ),
    );
  };
  // The beverage counts where there is one, the water otherwise.
  expect(await values(PREPARATIONS.v60)).toEqual([
    '5',
    '153',
    '1.25\u00a0(l/kg)',
    '3',
  ]);
  expect(await values(PREPARATIONS.espresso)).toEqual([
    '1',
    '18',
    '0.04\u00a0(l/kg)',
    '1',
  ]);
  expect(await values(PREPARATIONS.jebena)).toEqual([
    '0',
    '0',
    '0\u00a0(l/kg)',
    '0',
  ]);
  // Only a method with custom parameters says so.
  await expect(
    preparationCard(page, PREPARATIONS.jebena).getByText(
      'Parameters customized',
    ),
  ).toBeVisible();
  await expect(
    preparationCard(page, PREPARATIONS.v60).getByText('Parameters customized'),
  ).toHaveCount(0);

  await showTab(preparationSegment(page, 'Archive'));
  await expect
    .poll(() => preparationNames(page))
    .toEqual([PREPARATIONS.archived]);
  await expect(
    beanCardValue(preparationCard(page, PREPARATIONS.archived), 'Brews'),
  ).toHaveText('1');
});

test('the profile counts the current methods', async ({ page }) => {
  await startWithPreparations(page);
  await page.getByRole('button', { name: 'Back', exact: true }).click();

  await expect(
    page.getByRole('button', { name: /^Preparation methods 3 / }),
  ).toBeVisible();
});

test('without archived methods shown the page has no archive tab', async ({
  page,
}) => {
  await startWithPreparations(
    page,
    createPreparationDataSet({ show_archived_preparations: false }),
  );

  await expect(preparationSegment(page, 'Current')).toBeVisible();
  await expect(preparationSegment(page, 'Archive')).toHaveCount(0);
  await expect
    .poll(() => preparationNames(page))
    .toEqual([PREPARATIONS.v60, PREPARATIONS.espresso, PREPARATIONS.jebena]);
});

test('empty tabs say that no method was added or archived', async ({
  page,
}) => {
  const data = createPreparationDataSet();
  await startWithPreparations(page, {
    ...data,
    PREPARATION: data.PREPARATION.filter((entry) => entry.finished),
    BREWS: [],
  });

  await expect(preparationCards(page)).toHaveCount(0);
  await expect(
    page.getByText("You didn't add any brewing methods yet."),
  ).toBeVisible();
  // Without a method in the tab there is neither a search nor a sort.
  await expect(page.getByRole('searchbox')).toHaveCount(0);
  await expect(sortButton(page)).toHaveCount(0);

  await showTab(preparationSegment(page, 'Archive'));
  await expect
    .poll(() => preparationNames(page))
    .toEqual([PREPARATIONS.archived]);
});

test('an empty archive tab says that no method was archived', async ({
  page,
}) => {
  const data = createPreparationDataSet();
  await startWithPreparations(page, {
    ...data,
    PREPARATION: data.PREPARATION.filter((entry) => !entry.finished),
  });

  await showTab(preparationSegment(page, 'Archive'));
  await expect(preparationCards(page)).toHaveCount(0);
  await expect(
    page.getByText('You do not have any archived preparation methods.'),
  ).toBeVisible();
});

test('the search finds names, types and notes, several terms split by commas', async ({
  page,
}) => {
  await startWithPreparations(page);

  await searchPreparations(page, 'v60');
  await expect.poll(() => preparationNames(page)).toEqual([PREPARATIONS.v60]);
  await expect(preparationSegment(page, 'Current')).toHaveAccessibleName(
    'Current, 1 of 3 shown',
  );
  // The stored type, not its translation "Espresso Machine".
  await searchPreparations(page, 'portafilter');
  await expect
    .poll(() => preparationNames(page))
    .toEqual([PREPARATIONS.espresso]);
  await searchPreparations(page, 'DARK ROASTS');
  await expect
    .poll(() => preparationNames(page))
    .toEqual([PREPARATIONS.espresso]);
  await searchPreparations(page, 'jebena, v60');
  await expect
    .poll(() => preparationNames(page))
    .toEqual([PREPARATIONS.v60, PREPARATIONS.jebena]);
  await searchPreparations(page, 'siphon');
  await expect(preparationCards(page)).toHaveCount(0);
  await expect(
    page.getByText("You didn't add any brewing methods yet."),
  ).toBeVisible();
  // The search bar stays while it filters everything away.
  await expect(page.getByRole('searchbox')).toBeVisible();

  // Each tab has a search of its own.
  await showTab(preparationSegment(page, 'Archive'));
  await expect(page.getByRole('searchbox')).toHaveValue('');
  await expect
    .poll(() => preparationNames(page))
    .toEqual([PREPARATIONS.archived]);
  await showTab(preparationSegment(page, 'Current'));
  await expect(page.getByRole('searchbox')).toHaveValue('siphon');
});

test('the sort orders by name or by type and is stored per tab', async ({
  page,
}) => {
  await startWithPreparations(page);
  await expect(sortButton(page)).toHaveAccessibleName('Sort preparations');

  // An order alone sorts by name; by character code, so "Ä" comes last.
  await sortBy(page, { order: 'Ascending' });
  await expect
    .poll(() => preparationNames(page))
    .toEqual([PREPARATIONS.espresso, PREPARATIONS.v60, PREPARATIONS.jebena]);
  await expect(sortButton(page)).toHaveAccessibleName(
    'Sort preparations (active)',
  );
  expect((await storedPreparationSettings(page)).preparation_sort).toEqual({
    OPEN: { sort_after: 'NAME', sort_order: 'ASCENDING' },
    ARCHIVED: UNSORTED,
  });

  await sortBy(page, { order: 'Descending' });
  await expect
    .poll(() => preparationNames(page))
    .toEqual([PREPARATIONS.jebena, PREPARATIONS.v60, PREPARATIONS.espresso]);

  // By the stored type: CUSTOM_PREPARATION, PORTAFILTER, V60.
  await sortBy(page, { order: 'Ascending', after: 'Preparation type' });
  await expect
    .poll(() => preparationNames(page))
    .toEqual([PREPARATIONS.jebena, PREPARATIONS.espresso, PREPARATIONS.v60]);
  expect((await storedPreparationSettings(page)).preparation_sort.OPEN).toEqual(
    { sort_after: 'TYPE', sort_order: 'ASCENDING' },
  );

  // The archive keeps its own sort.
  await showTab(preparationSegment(page, 'Archive'));
  await expect(sortButton(page)).toHaveAccessibleName('Sort preparations');
  await showTab(preparationSegment(page, 'Current'));

  // The same after a restart.
  await page.goto('/');
  await openPreparationPage(page);
  await expect
    .poll(() => preparationNames(page))
    .toEqual([PREPARATIONS.jebena, PREPARATIONS.espresso, PREPARATIONS.v60]);

  await sortButton(page).click();
  await page.getByRole('button', { name: 'Reset filter' }).click();
  await dialogsClosed(page);
  await expect
    .poll(() => preparationNames(page))
    .toEqual([PREPARATIONS.v60, PREPARATIONS.espresso, PREPARATIONS.jebena]);
  expect((await storedPreparationSettings(page)).preparation_sort).toEqual({
    OPEN: UNSORTED,
    ARCHIVED: UNSORTED,
  });
});

test('closing the sort sheet keeps the order', async ({ page }) => {
  await startWithPreparations(page);

  await sortButton(page).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Sort preparations' }),
  ).toBeAttached();
  await page.locator('app-preparation-sort').getByText('Descending').click();
  await page.keyboard.press('Escape');
  await dialogsClosed(page);

  await expect
    .poll(() => preparationNames(page))
    .toEqual([PREPARATIONS.v60, PREPARATIONS.espresso, PREPARATIONS.jebena]);
  // Nothing was stored.
  expect(
    (await storedPreparationSettings(page)).preparation_sort,
  ).toBeUndefined();
});
