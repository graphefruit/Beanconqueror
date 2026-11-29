import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { dialogsClosed, showTab } from './support/beans';
import {
  createGraphDataSet,
  graphAction,
  graphCard,
  graphNameField,
  graphNames,
  GRAPHS,
  graphSegment,
  openGraphMenu,
  startWithGraphs,
  storedGraph,
  storedGraphs,
  TURBO_NOTE,
} from './support/graphs';
import { readStoredValue } from './support/stored-values';
import { toast } from './support/toast';

/**
 * Characterization of the menu of a graph card as it works today: details, editing by long
 * press, sharing, archiving and deleting.
 */

/** The profile the browser build reads for every stored flow profile path. */
function bundledProfile(): unknown {
  const file = resolve(
    test.info().project.testDir,
    '../src/assets/BeanconquerorFlowTestDataFourth.json',
  );
  return JSON.parse(readFileSync(file, 'utf8'));
}

async function menuEntries(page: Page, name: string): Promise<string[]> {
  await openGraphMenu(page, name);
  // Ionic puts the content of a sheet into its dialog through a slot, so it is found by element.
  const entries = page.locator('actions-popover ion-item');
  await expect(entries.first()).toBeVisible();
  const texts = await entries.allInnerTexts();
  await page.keyboard.press('Escape');
  await dialogsClosed(page);
  return texts.map((entry) => entry.trim());
}

test('the menu offers archiving only for a current graph', async ({ page }) => {
  await startWithGraphs(page);

  expect(await menuEntries(page, GRAPHS.turbo)).toEqual([
    'Details',
    'Edit',
    'Share',
    'Archive',
    'Delete',
  ]);
  await showTab(graphSegment(page, 'Archive'));
  expect(await menuEntries(page, GRAPHS.archived)).toEqual([
    'Details',
    'Edit',
    'Share',
    'Delete',
  ]);
});

test('a tap on a card and "Details" show the graph large', async ({ page }) => {
  await startWithGraphs(page);
  const detail = page.locator('app-graph-detail');

  for (const open of [
    () => graphCard(page, GRAPHS.turbo).locator('ion-card').click(),
    () => graphAction(page, GRAPHS.turbo, 'Details'),
  ]) {
    await open();
    await expect(
      detail
        .getByRole('img', { name: /^Flow profile graph\./ })
        .locator('.uplot canvas'),
    ).toBeVisible();
    await detail.getByRole('button', { name: 'Close' }).click();
    await dialogsClosed(page);
  }
});

test('a long press on a card opens the graph for editing', async ({ page }) => {
  await startWithGraphs(page);

  // As `longPress` of the bean tests, but on a handle: the opened sheet hides the card from
  // the locator by role before the finger is lifted.
  const card = await graphCard(page, GRAPHS.turbo)
    .locator('ion-card')
    .elementHandle();
  await card!.dispatchEvent('touchstart');
  await page.clock.runFor(600);
  await card!.dispatchEvent('touchend');

  await expect(page.getByRole('heading', { name: 'Edit graph' })).toBeVisible();
  await expect(graphNameField(page)).toHaveValue(GRAPHS.turbo);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await dialogsClosed(page);
});

test('"Share" downloads the name, note and flow profile of the graph', async ({
  page,
}) => {
  const data = createGraphDataSet();
  await startWithGraphs(page, data);
  const turbo = data.GRAPH.find((graph) => graph.name === GRAPHS.turbo)!;

  const download = page.waitForEvent('download');
  await graphAction(page, GRAPHS.turbo, 'Share');

  const file = await download;
  expect(file.suggestedFilename()).toBe(`${turbo.config.uuid}_export.json`);
  const path = await file.path();
  expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual({
    NAME: GRAPHS.turbo,
    NOTE: TURBO_NOTE,
    DATA: bundledProfile(),
  });
  await dialogsClosed(page);
  expect(await storedGraphs(page)).toEqual(data.GRAPH);
});

test('archiving a graph moves it to the archive', async ({ page }) => {
  const data = createGraphDataSet();
  await startWithGraphs(page, data);
  const turbo = data.GRAPH.find((graph) => graph.name === GRAPHS.turbo)!;

  await graphAction(page, GRAPHS.turbo, 'Archive');

  await expect(toast(page, 'Graph archived')).toBeVisible();
  await dialogsClosed(page);
  expect(await graphNames(page)).toEqual([GRAPHS.blooming, GRAPHS.empty]);
  expect(await storedGraph(page, GRAPHS.turbo)).toEqual({
    ...turbo,
    finished: true,
    config: {
      ...turbo.config,
      // Estimated from unix_timestamp when the change is recorded.
      created_at: turbo.config.unix_timestamp * 1000,
      rev: 1,
      updated_at: expect.any(Number),
      updated_by: expect.any(String),
    },
  });

  await showTab(graphSegment(page, 'Archive'));
  expect(await graphNames(page)).toEqual([GRAPHS.archived, GRAPHS.turbo]);
});

test('a graph is deleted only after a question', async ({ page }) => {
  const data = createGraphDataSet();
  await startWithGraphs(page, data);
  const turbo = data.GRAPH.find((graph) => graph.name === GRAPHS.turbo)!;

  await graphAction(page, GRAPHS.turbo, 'Delete');
  const question = page.getByRole('alertdialog');
  await expect(question).toHaveAccessibleName(
    'Are you sure? Do you want to delete this graph?',
  );
  await question.getByRole('button', { name: 'No' }).click();
  await dialogsClosed(page);
  expect(await storedGraphs(page)).toEqual(data.GRAPH);

  await graphAction(page, GRAPHS.turbo, 'Delete');
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Yes' })
    .click();

  // The browser build cannot delete the flow file; the graph is deleted all the same.
  await expect(toast(page, 'Graph deleted')).toBeVisible();
  await dialogsClosed(page);
  expect(await graphNames(page)).toEqual([GRAPHS.blooming, GRAPHS.empty]);
  expect(await storedGraphs(page)).toEqual(
    data.GRAPH.filter((graph) => graph !== turbo),
  );
  await expect
    .poll(() => readStoredValue(page, 'DELETION_JOURNAL'))
    .toEqual([
      expect.objectContaining({ collection: 'GRAPH', uuid: turbo.config.uuid }),
    ]);
});
