import { expect, type Locator, type Page } from '@playwright/test';

import { createBeanDataSet, type BeanDataSet } from './bean-data';
import { BEAN_TEST_NOW } from './beans';
import { openFromProfile } from './profile';
import { seedDatabase } from './seed';
import { readStoredValue } from './stored-values';
import type { EntryConfig } from './synthetic-data';

/**
 * Data and helpers for the tests of the graph library. The library is hidden by default
 * (`show_graph_section`), so the data set switches it on. The browser build reads a bundled
 * sample profile for every stored flow profile path and offers another bundled profile when a
 * graph is uploaded, so no flow file is needed; it cannot write or delete flow files.
 */

export const GRAPHS = {
  /** With a flow profile and a note of two lines. */
  turbo: 'Turbo shot',
  /** With a flow profile. */
  blooming: 'Blooming',
  /** Without a flow profile; sorts with the O. */
  empty: 'Ölberg',
  /** Archived, with a flow profile. */
  archived: 'Lever classic',
} as const;

export const TURBO_NOTE = 'Fast\nand hot';

/** `src/classes/graph/graph.ts`. */
export interface StoredGraph {
  name: string;
  note: string;
  flow_profile: string;
  finished: boolean;
  config: EntryConfig & Record<string, unknown>;
}

export interface GraphTestSettings {
  show_graph_section: boolean;
  show_archived_graphs: boolean;
  show_archived_beans: boolean;
}

export type GraphDataSet = Omit<BeanDataSet, 'SETTINGS' | 'GRAPH'> & {
  SETTINGS: (BeanDataSet['SETTINGS'][number] & GraphTestSettings)[];
  GRAPH: StoredGraph[];
};

function graphUuid(index: number): string {
  return `graf-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

export function flowProfilePath(uuid: string): string {
  return `graphs/${uuid}_flow_profile.json`;
}

export function createGraphDataSet(
  settings: Partial<GraphTestSettings> = {},
): GraphDataSet {
  const base = createBeanDataSet({ now: BEAN_TEST_NOW });
  const graph = (
    index: number,
    name: string,
    values: Partial<StoredGraph> = {},
  ): StoredGraph => ({
    name,
    note: '',
    flow_profile: flowProfilePath(graphUuid(index)),
    finished: false,
    config: {
      uuid: graphUuid(index),
      unix_timestamp: Math.floor(BEAN_TEST_NOW.getTime() / 1000) - index,
    },
    ...values,
  });
  return {
    ...base,
    GRAPH: [
      graph(1, GRAPHS.turbo, { note: TURBO_NOTE }),
      graph(2, GRAPHS.blooming),
      graph(3, GRAPHS.empty, { flow_profile: '' }),
      graph(4, GRAPHS.archived, { finished: true }),
    ],
    SETTINGS: [
      {
        ...base.SETTINGS[0],
        show_graph_section: true,
        show_archived_graphs: true,
        show_archived_beans: true,
        ...settings,
      },
    ],
  };
}

/**
 * Starts the app as an installation that holds the graph data set, with the browser clock at
 * `BEAN_TEST_NOW`, and shows the graph library.
 */
export async function startWithGraphs(
  page: Page,
  data: object = createGraphDataSet(),
): Promise<void> {
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, data);
  await page.goto('/');
  await openGraphPage(page);
}

export async function openGraphPage(page: Page): Promise<void> {
  await openFromProfile(page, 'Graphs');
  await expect(page.getByRole('button', { name: 'Add graph' })).toBeVisible();
}

/** The cards of the graph library. A card has neither a role nor a name, so it is found by its element. */
export function graphCards(page: Page): Locator {
  return page.locator('graph-information-card').filter({ visible: true });
}

export function graphCard(page: Page, name: string): Locator {
  return graphCards(page).filter({
    has: page.getByRole('heading', { level: 2, name, exact: true }),
  });
}

/** The names of the cards on screen, from top to bottom. */
export async function graphNames(page: Page): Promise<string[]> {
  return (await graphCards(page).getByRole('heading').allInnerTexts()).map(
    (name) => name.trim(),
  );
}

/** The small graph of a card, a picture named for screen readers. */
export function cardGraph(card: Locator): Locator {
  return card.getByRole('img', { name: 'Flow profile graph' });
}

/** One of the tabs "Current" and "Archive" above the list. */
export function graphSegment(page: Page, name: 'Current' | 'Archive'): Locator {
  return page.locator('app-graph').getByRole('tab', { name, exact: true });
}

/** Opens the menu of a graph card. */
export async function openGraphMenu(page: Page, name: string): Promise<void> {
  await graphCard(page, name)
    .getByRole('button', { name: `More actions for ${name}` })
    .click();
}

/** Opens the menu of a graph card and picks an entry. */
export async function graphAction(
  page: Page,
  name: string,
  action: string,
): Promise<void> {
  await openGraphMenu(page, name);
  await page.getByRole('menuitem', { name: action, exact: true }).click();
}

/** The name field of the add and edit sheets; see `beanField` for the disabled copy. */
export function graphNameField(page: Page): Locator {
  return page.getByRole('textbox', {
    name: 'Name*',
    exact: true,
    disabled: false,
  });
}

/** The notes field of the add and edit sheets. */
export function graphNotesField(page: Page): Locator {
  return page.getByRole('textbox', { name: 'Notes', disabled: false });
}

export async function storedGraphs(page: Page): Promise<StoredGraph[]> {
  return (await readStoredValue<StoredGraph[]>(page, 'GRAPH')) ?? [];
}

export async function storedGraph(
  page: Page,
  name: string,
): Promise<StoredGraph | undefined> {
  return (await storedGraphs(page)).find((graph) => graph.name === name);
}

/** The large graph of a brew, a stored graph or a profile not stored yet. */
export function largeGraph(page: Page): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return page.locator('app-graph-detail');
}

/** The chart drawn in a graph picture (role img). */
export function drawnChart(picture: Locator): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return picture.locator('.uplot canvas');
}

/** The time at the cursor in the values bar of the large graph. */
export function cursorTime(large: Locator): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return large.locator('.values .time');
}

/** The sheet "View" of the live view and the large graph. */
export function viewSheet(page: Page): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return page.locator('app-live-view-sheet');
}
