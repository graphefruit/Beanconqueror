import { expect, type Locator, type Page } from '@playwright/test';

import { createBeanDataSet, type BeanDataSet } from './bean-data';
import { BEAN_TEST_NOW } from './beans';
import {
  cardAction,
  cardBarAction,
  cardFacts,
  listCard,
  listCardButton,
  listCards,
  listNames,
  openCardMenu,
  openListCard,
} from './list-cards';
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
  await openFromProfile(page, 'Reference curves');
  // Without a curve the empty list offers adding as well.
  await expect(
    page.getByRole('button', { name: 'Add reference curve' }).first(),
  ).toBeVisible();
}

/** The cards of the reference curves, as every equipment list has them. */
export const graphCards = listCards;
export const graphCard = listCard;
export const graphCardButton = listCardButton;
export const graphNames = listNames;
export const openGraphCard = openListCard;
export const openGraphMenu = openCardMenu;
export const graphAction = cardAction;
export const graphBarAction = cardBarAction;
export const graphFacts = cardFacts;

/** The curve of an opened card: the button into the large graph. */
export function cardGraph(card: Locator): Locator {
  return card.getByRole('button', { name: /^Enlarge graph: / });
}

/** The last row of the list, "Archive · 2 reference curves", while curves are archived. */
export function graphArchiveRow(page: Page): Locator {
  return page.getByRole('button', {
    name: /^Archive, \d+ reference curves?$/,
  });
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
