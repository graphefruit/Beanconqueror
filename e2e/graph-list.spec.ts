import { expect, test } from './fixtures';
import { showTab } from './support/beans';
import {
  cardGraph,
  createGraphDataSet,
  graphCard,
  graphCards,
  graphNames,
  GRAPHS,
  graphSegment,
  startWithGraphs,
} from './support/graphs';
import { headingOutline } from './support/headings';
import { seedDatabase } from './support/seed';
import { mainTabName } from './support/texts';

/**
 * Characterization of the graph library as it works today: the profile entry, the tabs
 * "Current" and "Archive", the order of the cards and what a card shows.
 */

test('the library lists the current graphs by name, each with its graph', async ({
  page,
}) => {
  await startWithGraphs(page);

  await expect(graphSegment(page, 'Current')).toHaveAttribute(
    'aria-selected',
    'true',
  );
  // Sorted by the language: "Ölberg" comes with the O.
  expect(await graphNames(page)).toEqual([
    GRAPHS.blooming,
    GRAPHS.empty,
    GRAPHS.turbo,
  ]);
  expect(
    (await headingOutline(page)).filter(({ level }) => level <= 2),
  ).toEqual(
    expect.arrayContaining([
      { level: 1, name: 'Graphs' },
      { level: 2, name: GRAPHS.blooming },
      { level: 2, name: GRAPHS.empty },
      { level: 2, name: GRAPHS.turbo },
    ]),
  );

  await expect(
    cardGraph(graphCard(page, GRAPHS.turbo)).locator('.uplot canvas'),
  ).toBeVisible();
  await expect(
    cardGraph(graphCard(page, GRAPHS.blooming)).locator('.uplot canvas'),
  ).toBeVisible();
  // A graph without a flow profile shows only its name; the card shows no note.
  await expect(cardGraph(graphCard(page, GRAPHS.empty))).toHaveCount(0);
  await expect(graphCard(page, GRAPHS.turbo)).not.toContainText('Fast');

  await showTab(graphSegment(page, 'Archive'));
  expect(await graphNames(page)).toEqual([GRAPHS.archived]);
});

test('the profile shows the library only when the graph section is on', async ({
  page,
}) => {
  await seedDatabase(page, createGraphDataSet({ show_graph_section: false }));
  await page.goto('/');
  await page.getByRole('tab', { name: mainTabName('Profile') }).click();
  await expect(page).toHaveURL(/\/home\/profile$/);
  const profile = page.locator('app-profile');
  await expect(profile.getByRole('link', { name: /^Grinders/ })).toBeVisible();
  await expect(profile.getByRole('link', { name: /^Graphs/ })).toHaveCount(0);
});

test('the profile entry names the library and goes back to the profile', async ({
  page,
}) => {
  await startWithGraphs(page);
  await page.getByRole('button', { name: 'Back' }).click();

  await expect(
    page
      .locator('app-profile')
      .getByRole('link', { name: 'Graphs Reference curves for brewing' }),
  ).toBeVisible();
});

test('without archived graphs shown the library has no archive tab', async ({
  page,
}) => {
  await startWithGraphs(
    page,
    createGraphDataSet({ show_archived_graphs: false }),
  );

  await expect(graphSegment(page, 'Current')).toBeVisible();
  await expect(graphSegment(page, 'Archive')).toHaveCount(0);
  expect(await graphNames(page)).toEqual([
    GRAPHS.blooming,
    GRAPHS.empty,
    GRAPHS.turbo,
  ]);
});

test('an empty current tab says that there are no entries', async ({
  page,
}) => {
  const data = createGraphDataSet();
  await startWithGraphs(page, {
    ...data,
    GRAPH: data.GRAPH.filter((graph) => graph.finished),
  });

  await expect(graphCards(page)).toHaveCount(0);
  await expect(page.getByText('No entries', { exact: true })).toBeVisible();

  await showTab(graphSegment(page, 'Archive'));
  expect(await graphNames(page)).toEqual([GRAPHS.archived]);
});

test('an empty archive tab says that there are no archived entries', async ({
  page,
}) => {
  const data = createGraphDataSet();
  await startWithGraphs(page, {
    ...data,
    GRAPH: data.GRAPH.filter((graph) => !graph.finished),
  });

  await showTab(graphSegment(page, 'Archive'));
  await expect(graphCards(page)).toHaveCount(0);
  await expect(
    page.getByText('No archived entries', { exact: true }),
  ).toBeVisible();
});

// Bug: graph.page.html decides on settings.show_archived_beans (the setting of the bean list)
// whether the archive tab lists anything, instead of on show_archived_graphs, which shows the
// tab. With archived beans hidden the tab is shown but stays empty, without its empty text.
test.fixme('the archive tab lists the archived graphs while archived beans are hidden', async ({
  page,
}) => {
  await startWithGraphs(
    page,
    createGraphDataSet({ show_archived_beans: false }),
  );

  await showTab(graphSegment(page, 'Archive'));
  expect(await graphNames(page)).toEqual([GRAPHS.archived]);
});
