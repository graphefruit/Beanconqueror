import { expect, test } from './fixtures';
import {
  cardGraph,
  createGraphDataSet,
  graphArchiveRow,
  graphCard,
  graphFacts,
  graphNames,
  GRAPHS,
  openGraphCard,
  startWithGraphs,
} from './support/graphs';
import { seedDatabase } from './support/seed';
import { mainTabName } from './support/texts';
import { liveAnnouncer } from './support/toast';

/**
 * The reference curves of the profile in the list pattern of the equipment:
 * the sentence on what they are, the current curves by name, the archive
 * behind its row and as a filter with its chip, and what an opened card
 * shows. Only this page.
 */

test('the page lists the current curves by name and says what they are', async ({
  page,
}) => {
  await startWithGraphs(page);

  await expect(
    page.getByRole('heading', { level: 1, name: 'Reference curves' }),
  ).toBeVisible();
  await expect(
    page.getByRole('paragraph').filter({
      hasText:
        'A reference curve sits behind your curve while brewing, to brew it again.',
    }),
  ).toBeVisible();
  // Sorted by the language: "Ölberg" comes with the O.
  await expect
    .poll(() => graphNames(page))
    .toEqual([GRAPHS.blooming, GRAPHS.empty, GRAPHS.turbo]);
  await expect(graphArchiveRow(page)).toHaveAccessibleName(
    'Archive, 1 reference curve',
  );
});

test('an opened card shows its curve as the way into the large graph, and its notes', async ({
  page,
}) => {
  await startWithGraphs(page);

  await openGraphCard(page, GRAPHS.turbo);
  const card = graphCard(page, GRAPHS.turbo);
  await expect(cardGraph(card).locator('.uplot canvas').first()).toBeVisible();
  expect(await graphFacts(card)).toEqual([
    'Notes: Fast and hot',
    'Reference in: no brew',
  ]);

  await cardGraph(card).click();
  const large = page.locator('app-graph-detail');
  await expect(
    large.getByRole('heading', { level: 1, name: GRAPHS.turbo }),
  ).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(large).toBeHidden();
  await expect(cardGraph(card)).toBeFocused();
});

test('the archive opens from its row with its chip, which says what shows after it is removed', async ({
  page,
}) => {
  await startWithGraphs(page);

  await graphArchiveRow(page).click();
  await expect.poll(() => graphNames(page)).toEqual([GRAPHS.archived]);
  await expect(
    page.getByRole('button', { name: /^Sort and filter, .*, 1 filter set$/ }),
  ).toHaveCount(1);
  const chip = page.getByRole('button', { name: 'Archive, remove filter' });
  await expect(chip).toBeVisible();
  // The announcer holds the same words: the line is read as a paragraph.
  await expect(
    page.getByRole('paragraph').filter({ hasText: '1 of 4 reference curves' }),
  ).toBeVisible();

  await chip.click();
  await expect
    .poll(() => graphNames(page))
    .toEqual([GRAPHS.blooming, GRAPHS.empty, GRAPHS.turbo]);
  await expect(liveAnnouncer(page)).toHaveText(
    'Filter Archive removed, 3 reference curves',
  );
});

test('without archived curves shown the list has no archive row', async ({
  page,
}) => {
  await startWithGraphs(
    page,
    createGraphDataSet({ show_archived_graphs: false }),
  );

  await expect
    .poll(() => graphNames(page))
    .toEqual([GRAPHS.blooming, GRAPHS.empty, GRAPHS.turbo]);
  await expect(graphArchiveRow(page)).toHaveCount(0);
});

test('without a curve the page says what a reference curve is and offers to add one', async ({
  page,
}) => {
  await startWithGraphs(page, { ...createGraphDataSet(), GRAPH: [] });

  await expect(page.getByText('No reference curve yet.')).toBeVisible();
  await expect(
    page.getByRole('paragraph').filter({
      hasText:
        'A reference curve sits behind your curve while brewing, to brew it again.',
    }),
  ).toHaveCount(0);
});

test('the profile shows the page only when the section is on', async ({
  page,
}) => {
  await seedDatabase(page, createGraphDataSet({ show_graph_section: false }));
  await page.goto('/');
  await page.getByRole('tab', { name: mainTabName('Profile') }).click();
  await expect(page).toHaveURL(/\/home\/profile$/);
  const profile = page.locator('app-profile');
  await expect(
    profile.getByRole('button', { name: /^Grinders/ }),
  ).toBeVisible();
  await expect(
    profile.getByRole('button', { name: /^Reference curves/ }),
  ).toHaveCount(0);
});
