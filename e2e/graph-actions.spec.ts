import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { expect, test } from './fixtures';
import { answerDeleteQuestion, dialogsClosed } from './support/beans';
import {
  createGraphDataSet,
  graphAction,
  graphArchiveRow,
  graphBarAction,
  graphNameField,
  graphNames,
  GRAPHS,
  openGraphMenu,
  startWithGraphs,
  storedGraph,
  storedGraphs,
  TURBO_NOTE,
} from './support/graphs';
import { sheetEntryNames } from './support/list-cards';
import { readStoredValue } from './support/stored-values';
import { toast, toastButton, toastRunsOut } from './support/toast';

/**
 * The bar and the menu "…" of the card of a reference curve: editing,
 * sharing as a file, archiving and restoring with Undo, deleting with Undo.
 * Only this page.
 */

/** The profile the browser build reads for every stored flow profile path. */
function bundledProfile(): unknown {
  const file = resolve(
    test.info().project.testDir,
    '../src/assets/BeanconquerorFlowTestDataFourth.json',
  );
  return JSON.parse(readFileSync(file, 'utf8'));
}

test('the menu edits and shares first, archives and deletes last', async ({
  page,
}) => {
  await startWithGraphs(page);

  await openGraphMenu(page, GRAPHS.turbo);
  expect(await sheetEntryNames(page)).toEqual([
    'Edit',
    'Share …',
    'Archive',
    'Delete',
  ]);
  await page.keyboard.press('Escape');
  await dialogsClosed(page);
});

test('"Edit" of the card opens the curve in its form', async ({ page }) => {
  await startWithGraphs(page);

  await graphBarAction(page, GRAPHS.turbo, 'Edit');

  await expect(
    page.getByRole('heading', { name: 'Edit reference curve' }),
  ).toBeVisible();
  await expect(graphNameField(page)).toHaveValue(GRAPHS.turbo);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await dialogsClosed(page);
});

test('"Share …" downloads the name, note and flow profile of the curve', async ({
  page,
}) => {
  const data = createGraphDataSet();
  await startWithGraphs(page, data);
  const turbo = data.GRAPH.find((graph) => graph.name === GRAPHS.turbo)!;

  const download = page.waitForEvent('download');
  await graphAction(page, GRAPHS.turbo, 'Share …');

  const file = await download;
  expect(file.suggestedFilename()).toBe(`${turbo.config.uuid}_export.json`);
  expect(JSON.parse(readFileSync(await file.path(), 'utf8'))).toEqual({
    NAME: GRAPHS.turbo,
    NOTE: TURBO_NOTE,
    DATA: bundledProfile(),
  });
  expect(await storedGraphs(page)).toEqual(data.GRAPH);
});

test('archiving moves the curve to the archive, where it is restored', async ({
  page,
}) => {
  await startWithGraphs(page);

  await graphAction(page, GRAPHS.turbo, 'Archive');

  await expect(toast(page, `“${GRAPHS.turbo}” archived`)).toBeVisible();
  await expect
    .poll(() => graphNames(page))
    .toEqual([GRAPHS.blooming, GRAPHS.empty]);
  await expect
    .poll(async () => (await storedGraph(page, GRAPHS.turbo))?.finished)
    .toBe(true);

  await graphArchiveRow(page).click();
  await expect
    .poll(() => graphNames(page))
    .toEqual([GRAPHS.archived, GRAPHS.turbo]);
  await graphBarAction(page, GRAPHS.turbo, 'Restore');
  await expect
    .poll(async () => (await storedGraph(page, GRAPHS.turbo))?.finished)
    .toBe(false);
});

test('a curve without brews is deleted after the question, once Undo is gone', async ({
  page,
}) => {
  const data = createGraphDataSet();
  await startWithGraphs(page, data);
  const turbo = data.GRAPH.find((graph) => graph.name === GRAPHS.turbo)!;

  await graphAction(page, GRAPHS.turbo, 'Delete');
  await answerDeleteQuestion(page, GRAPHS.turbo, 'Yes');

  const message = `“${GRAPHS.turbo}” deleted`;
  await expect(toast(page, message)).toBeVisible();
  await expect
    .poll(() => graphNames(page))
    .toEqual([GRAPHS.blooming, GRAPHS.empty]);
  await toastRunsOut(page, message);
  await expect
    .poll(() => storedGraphs(page))
    .toEqual(data.GRAPH.filter((graph) => graph !== turbo));
  await expect
    .poll(() => readStoredValue(page, 'DELETION_JOURNAL'))
    .toEqual([
      expect.objectContaining({ collection: 'GRAPH', uuid: turbo.config.uuid }),
    ]);
});
