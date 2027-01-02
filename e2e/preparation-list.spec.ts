import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { expectScreenContract } from './support/a11y-contract';
import { dialogsClosed } from './support/beans';
import { headingOutline } from './support/headings';
import { cardFacts, cardPlaces, cardSubline } from './support/list-cards';
import {
  createPreparationDataSet,
  openPreparationFilter,
  openPreparationPage,
  preparationCard,
  preparationCardHead,
  preparationCards,
  preparationNames,
  PREPARATIONS,
  showPreparationArchive,
  startWithPreparations,
  storedPreparationSettings,
} from './support/preparations';

/**
 * The page of the preparation methods: the head with title, search and "Sort and filter",
 * the cards used last first, the archive row and the archive as a state that Back leaves first,
 * the search with the archived hits apart, and the sheet "Sort and filter".
 */

/** As the data set uses them: the espresso brewed last, the V60 before, the Jebena never. */
const USED_LAST_FIRST = [
  PREPARATIONS.espresso,
  PREPARATIONS.v60,
  PREPARATIONS.jebena,
];

const searchField = (page: Page) =>
  page.getByRole('searchbox', { name: 'Search preparations' });

const archiveRow = (page: Page) =>
  page
    .locator('preparation')
    .getByRole('button', { name: 'Archive, 1 preparation' });

/** The words of the places of a bar. */
/** Where the arrow of the head of `card` stands within the card. */
async function arrowPlace(card: Locator): Promise<{ x: number; y: number }> {
  // In one frame: the page may still slide in.
  return card.evaluate((host) => {
    const box = host.getBoundingClientRect();
    const arrow = host.querySelector('.chevron')!.getBoundingClientRect();
    return {
      x: Math.round(arrow.x - box.x),
      y: Math.round(arrow.y - box.y),
    };
  });
}

const listStatus = (page: Page) =>
  page.locator('preparation app-active-chips .status');

test('the page lists the current methods used last first, each with its brews', async ({
  page,
}) => {
  await startWithPreparations(page);

  await expect.poll(() => preparationNames(page)).toEqual(USED_LAST_FIRST);
  expect(
    (await headingOutline(page)).filter(({ level }) => level === 1),
  ).toEqual(expect.arrayContaining([{ level: 1, name: 'Preparations' }]));
  // One stop per card: the name says the style and the brews, which the card shows.
  await expect(
    preparationCardHead(page, PREPARATIONS.v60),
  ).toHaveAccessibleName(/^V60 ?, Pourover, 5 brews, last used /);
  // Brews and last use stand at their places below the style.
  const v60 = preparationCard(page, PREPARATIONS.v60);
  expect(await cardSubline(v60)).toEqual(['Pourover']);
  expect(await cardPlaces(v60)).toEqual([
    'Brews: 5',
    expect.stringMatching(/^used: \S/),
  ]);
  await expect(
    preparationCardHead(page, PREPARATIONS.jebena),
  ).toHaveAccessibleName(/^Äthiopische Jebena ?, Immersion$/);
  // The arrow in the head says that a card opens; no words name the gesture.
  await expect(page.getByText('Show more')).toHaveCount(0);
  await expect(archiveRow(page)).toBeVisible();
  // Nothing narrows the list, so it counts nothing.
  await expect(listStatus(page)).toHaveCount(0);
});

test('an open card shows its tools below its places, a row to all details, then Edit, Brew and "…" as its last line; each card opens on its own', async ({
  page,
}) => {
  await startWithPreparations(page);

  const v60 = preparationCard(page, PREPARATIONS.v60);
  const closed = await arrowPlace(v60);
  await preparationCardHead(page, PREPARATIONS.v60).click();
  await expect(preparationCardHead(page, PREPARATIONS.v60)).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  const actions = v60.getByRole('group', { name: 'Actions for V60' });
  await expect(actions.getByRole('button')).toHaveCount(4);
  for (const name of ['All details', 'Edit', 'Brew', 'More actions for V60']) {
    await expect(
      actions.getByRole('button', { name, exact: true }),
    ).toBeVisible();
  }
  const tools = v60.getByText('Paper filter, Metal filter');
  await expect(tools).toBeVisible();
  expect(await cardFacts(v60)).toEqual([
    'Accessories: Paper filter, Metal filter',
  ]);
  await expectScreenContract(page, { heading: 'Preparations' });
  // The places stay where they were, the tools follow them, the buttons
  // come last.
  const brews = (await v60.getByText('Brews', { exact: true }).boundingBox())!;
  const shown = (await tools.boundingBox())!;
  expect(shown.y).toBeGreaterThan(brews.y + brews.height);
  expect((await actions.boundingBox())!.y).toBeGreaterThan(
    shown.y + shown.height,
  );
  // The arrow turns in 0.2 s.
  await expect.poll(() => arrowPlace(v60)).toEqual(closed);

  // A second card opens beside the first; tapping one closes only that one.
  await preparationCardHead(page, PREPARATIONS.espresso).click();
  await expect(
    preparationCardHead(page, PREPARATIONS.espresso),
  ).toHaveAttribute('aria-expanded', 'true');
  await expect(preparationCardHead(page, PREPARATIONS.v60)).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await expect(actions).toBeVisible();

  await preparationCardHead(page, PREPARATIONS.v60).click();
  await expect(preparationCardHead(page, PREPARATIONS.v60)).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await expect(preparationCardHead(page, PREPARATIONS.v60)).toBeFocused();
  await expect(
    preparationCardHead(page, PREPARATIONS.espresso),
  ).toHaveAttribute('aria-expanded', 'true');
});

test('the profile counts the current methods', async ({ page }) => {
  await startWithPreparations(page);
  await page.getByRole('button', { name: 'Back to Profile' }).click();

  await expect(
    page.getByRole('button', { name: /^Preparations 3 / }),
  ).toBeVisible();
});

test('the archive is a state of the list that Back leaves first', async ({
  page,
}) => {
  await startWithPreparations(page);

  await showPreparationArchive(page);
  await expect
    .poll(() => preparationNames(page))
    .toEqual([PREPARATIONS.archived]);
  await expect(listStatus(page)).toHaveText('1 of 4 preparations');
  // The archive is a place of its own, no filter that the button counts.
  const filterKey = page.getByRole('button', { name: /^Sort and filter, / });
  await expect(filterKey).toHaveCount(1);
  await expect(filterKey).not.toHaveAccessibleName(/filters? set$/);
  const chemex = preparationCard(page, PREPARATIONS.archived);
  await expect(
    preparationCardHead(page, PREPARATIONS.archived),
  ).toHaveAccessibleName(/, in the archive$/);
  await preparationCardHead(page, PREPARATIONS.archived).click();
  await expect(
    chemex
      .getByRole('group', { name: 'Actions for Chemex' })
      .getByRole('button'),
  ).toHaveText(['All details', 'Edit', 'Restore', '']);

  // Back is named after where it goes: the current methods first.
  await page.getByRole('button', { name: 'Back to Preparations' }).click();
  await expect(page).toHaveURL(/\/home\/profile\/preparations$/);
  await expect.poll(() => preparationNames(page)).toEqual(USED_LAST_FIRST);
  await page.getByRole('button', { name: 'Back to Profile' }).click();
  await expect(page).toHaveURL(/\/home\/profile$/);
});

test('without archived methods shown the list has no archive', async ({
  page,
}) => {
  await startWithPreparations(
    page,
    createPreparationDataSet({ show_archived_preparations: false }),
  );

  await expect.poll(() => preparationNames(page)).toEqual(USED_LAST_FIRST);
  await expect(archiveRow(page)).toHaveCount(0);
  await searchField(page).fill('chemex');
  await expect(preparationCards(page)).toHaveCount(0);
  await expect(
    page.getByText('No preparation matches “chemex”.'),
  ).toBeVisible();
});

test('without any method the page offers the first one and no search', async ({
  page,
}) => {
  const data = createPreparationDataSet();
  await startWithPreparations(page, { ...data, PREPARATION: [], BREWS: [] });

  await expect(page.getByText('No preparation yet.')).toBeVisible();
  await expect(page.getByRole('searchbox')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: /^Sort and filter/ }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Add preparation' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Choose type' }),
  ).toBeVisible();
});

test('with archived methods only the card of the empty list leads to the archive', async ({
  page,
}) => {
  const data = createPreparationDataSet();
  await startWithPreparations(page, {
    ...data,
    PREPARATION: data.PREPARATION.filter((entry) => entry.finished),
  });

  await expect(preparationCards(page)).toHaveCount(0);
  await expect(archiveRow(page)).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Add preparation' }),
  ).toHaveCount(1);
  await page.getByRole('button', { name: 'Show archive' }).click();
  await expect
    .poll(() => preparationNames(page))
    .toEqual([PREPARATIONS.archived]);
  await expect(preparationCardHead(page, PREPARATIONS.archived)).toBeFocused();
});

test('the search finds names, types and notes, the archived hits apart', async ({
  page,
}) => {
  await startWithPreparations(page);

  await searchField(page).fill('v60');
  await expect.poll(() => preparationNames(page)).toEqual([PREPARATIONS.v60]);
  await expect(listStatus(page)).toHaveText('1 of 4 preparations');
  // The stored type, not its translation.
  await searchField(page).fill('portafilter');
  await expect
    .poll(() => preparationNames(page))
    .toEqual([PREPARATIONS.espresso]);
  await searchField(page).fill('DARK ROASTS');
  await expect
    .poll(() => preparationNames(page))
    .toEqual([PREPARATIONS.espresso]);
  await searchField(page).fill('jebena, v60');
  await expect
    .poll(() => preparationNames(page))
    .toEqual([PREPARATIONS.v60, PREPARATIONS.jebena]);

  // Archived hits follow under their own heading; no archive row.
  await searchField(page).fill('chemex');
  await expect(
    page.getByRole('heading', {
      level: 2,
      name: 'In the archive, 1 preparation',
    }),
  ).toBeVisible();
  await expect
    .poll(() => preparationNames(page))
    .toEqual([PREPARATIONS.archived]);
  await expect(archiveRow(page)).toHaveCount(0);

  await searchField(page).fill('siphon');
  await expect(preparationCards(page)).toHaveCount(0);
  await expect(
    page.getByText('No preparation matches “siphon”.'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Reset search' }).click();
  await expect.poll(() => preparationNames(page)).toEqual(USED_LAST_FIRST);
  await expect(searchField(page)).toBeFocused();
});

test('with nothing current left by the filters the list says what the archive holds', async ({
  page,
}) => {
  const data = createPreparationDataSet();
  // The Chemex is left as the only pourover, and it is archived.
  await startWithPreparations(page, {
    ...data,
    PREPARATION: data.PREPARATION.filter(
      (entry) => entry.name !== PREPARATIONS.v60,
    ),
  });

  const sheet = await openPreparationFilter(page);
  // The states of the list are boxes in the group "Filter".
  await expect(
    sheet.getByRole('group', { name: 'Filter' }).getByRole('checkbox'),
  ).toHaveAccessibleName('Archive, 1');
  await sheet.getByRole('button', { name: 'Pourover' }).click();
  await sheet.getByRole('button', { name: 'Show 0 preparations' }).click();
  await dialogsClosed(page);

  await expect(preparationCards(page)).toHaveCount(0);
  await expect(
    page.getByText('No preparation matches the filters.'),
  ).toBeVisible();
  await expect(
    page.getByText('1 matching preparation is in the archive.'),
  ).toBeVisible();
  await expect(archiveRow(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Reset filters' }).click();
  await expect(preparationCards(page)).toHaveCount(2);
  await expect(
    page.getByRole('button', { name: /^Sort and filter/ }),
  ).toBeFocused();
  // The message after the reset brings the filter back.
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(preparationCards(page)).toHaveCount(0);
});

test('the search offers the terms searched last while its field is empty', async ({
  page,
}) => {
  await startWithPreparations(page);
  const recent = page.getByRole('group', { name: 'Recent searches' });

  await searchField(page).fill('v60');
  await searchField(page).press('Enter');
  await searchField(page).fill('');
  await expect(recent.getByRole('button')).toHaveText(['v60', 'Clear history']);
  await recent.getByRole('button', { name: 'v60' }).click();
  await expect(searchField(page)).toHaveValue('v60');
  await expect.poll(() => preparationNames(page)).toEqual([PREPARATIONS.v60]);
  await expect(recent).toHaveCount(0);

  // Kept on the device only, after a restart too, until cleared.
  await page.goto('/');
  await openPreparationPage(page);
  await searchField(page).focus();
  await expect(recent.getByRole('button', { name: 'v60' })).toBeVisible();
  await recent.getByRole('button', { name: 'Clear history' }).click();
  await expect(recent).toHaveCount(0);
  await expect(searchField(page)).toBeFocused();
});

test('the sheet sorts and filters, the sort is kept after a restart', async ({
  page,
}) => {
  await startWithPreparations(page);
  const filterButton = page.getByRole('button', { name: /^Sort and filter/ });
  await expect(filterButton).toHaveAccessibleName(
    'Sort and filter, sorted by Last used, Newest first',
  );

  let sheet = await openPreparationFilter(page);
  await expect(sheet.getByRole('button', { name: 'Reset' })).toHaveCount(0);
  await sheet.getByRole('radio', { name: 'Name' }).click();
  await expect(sheet.getByRole('radio', { name: 'A to Z' })).toBeVisible();
  await sheet.getByRole('radio', { name: 'Z to A' }).click();
  await sheet.getByRole('button', { name: 'Show 3 preparations' }).click();
  await dialogsClosed(page);
  // By the language: "Ä" comes with the A.
  await expect
    .poll(() => preparationNames(page))
    .toEqual([PREPARATIONS.v60, PREPARATIONS.espresso, PREPARATIONS.jebena]);
  expect((await storedPreparationSettings(page)).preparation_sort.OPEN).toEqual(
    { sort_after: 'NAME', sort_order: 'DESCENDING' },
  );

  // A style is a filter: counted on the button and shown as a chip.
  sheet = await openPreparationFilter(page);
  await sheet.getByRole('button', { name: 'Pourover' }).click();
  await expect(sheet.getByRole('button', { name: 'Pourover' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await sheet.getByRole('button', { name: 'Show 1 preparation' }).click();
  await dialogsClosed(page);
  await expect.poll(() => preparationNames(page)).toEqual([PREPARATIONS.v60]);
  await expect(filterButton).toHaveAccessibleName(
    'Sort and filter, sorted by Name, Z to A, 1 filter set',
  );
  await page.getByRole('button', { name: 'Pourover, remove filter' }).click();
  await expect.poll(() => preparationNames(page)).toHaveLength(3);

  // The sort is stored; the filters are not.
  await page.goto('/');
  await openPreparationPage(page);
  await expect
    .poll(() => preparationNames(page))
    .toEqual([PREPARATIONS.v60, PREPARATIONS.espresso, PREPARATIONS.jebena]);
});

test('closing the sheet keeps the order', async ({ page }) => {
  await startWithPreparations(page);

  const sheet = await openPreparationFilter(page);
  await sheet.getByRole('radio', { name: 'Name' }).click();
  await sheet.getByRole('button', { name: 'Close' }).click();
  await dialogsClosed(page);

  await expect.poll(() => preparationNames(page)).toEqual(USED_LAST_FIRST);
  expect(
    (await storedPreparationSettings(page)).preparation_sort,
  ).toBeUndefined();
});
