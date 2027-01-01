import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { dialogsClosed } from './support/beans';
import { answerDiscardQuestion } from './support/discard';
import {
  createGraphDataSet,
  graphAction,
  graphArchiveRow,
  graphNameField,
  graphNames,
  graphNotesField,
  GRAPHS,
  startWithGraphs,
  storedGraph,
  storedGraphs,
  TURBO_NOTE,
} from './support/graphs';
import { toast } from './support/toast';

/**
 * Characterization of editing a graph as it works today. The browser build shows a bundled
 * profile as the stored one and cannot write a new flow file, so the stored path stays.
 */

const save = (page: Page) => page.getByRole('button', { name: 'Save' });

async function openEdit(page: Page, name: string): Promise<void> {
  await graphAction(page, name, 'Edit');
  // A trial click waits until the sheet has finished sliding in.
  await page
    .getByRole('button', { name: 'Close', exact: true })
    .click({ trial: true });
}

test('the sheet shows the graph and saves a new name and note', async ({
  page,
}) => {
  const data = createGraphDataSet();
  await startWithGraphs(page, data);
  const turbo = data.GRAPH.find((graph) => graph.name === GRAPHS.turbo)!;

  await openEdit(page, GRAPHS.turbo);
  await expect(
    page.getByRole('heading', { name: 'Edit reference curve' }),
  ).toBeVisible();
  await expect(graphNameField(page)).toHaveValue(GRAPHS.turbo);
  await expect(graphNotesField(page)).toHaveValue(TURBO_NOTE);
  await expect(page.getByRole('button', { name: 'Show graph' })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Upload reference curve' }),
  ).toHaveCount(0);

  await graphNameField(page).fill('Allongé');
  await graphNotesField(page).fill('Long and thin');
  await save(page).click();

  await expect(toast(page, 'Reference curve edited')).toBeVisible();
  await dialogsClosed(page);
  await expect
    .poll(() => graphNames(page))
    .toEqual(['Allongé', GRAPHS.blooming, GRAPHS.empty]);
  expect(await storedGraph(page, 'Allongé')).toEqual({
    ...turbo,
    name: 'Allongé',
    note: 'Long and thin',
    config: {
      ...turbo.config,
      // Estimated from unix_timestamp when the change is recorded.
      created_at: turbo.config.unix_timestamp * 1000,
      rev: 1,
      updated_at: expect.any(Number),
      updated_by: expect.any(String),
    },
  });
});

test('a new profile keeps the stored path in the browser build', async ({
  page,
}) => {
  const data = createGraphDataSet();
  await startWithGraphs(page, data);
  const blooming = data.GRAPH.find((graph) => graph.name === GRAPHS.blooming)!;

  await openEdit(page, GRAPHS.blooming);
  await page.getByRole('button', { name: 'Remove curve' }).click();
  await expect(save(page)).toBeDisabled();
  await page.getByRole('button', { name: 'Upload reference curve' }).click();
  await expect(save(page)).toBeEnabled();
  await save(page).click();

  await expect(toast(page, 'Reference curve edited')).toBeVisible();
  await dialogsClosed(page);
  expect((await storedGraph(page, GRAPHS.blooming))?.flow_profile).toBe(
    blooming.flow_profile,
  );
});

test('without a name the graph cannot be saved, and discarding keeps it', async ({
  page,
}) => {
  const data = createGraphDataSet();
  await startWithGraphs(page, data);

  await openEdit(page, GRAPHS.turbo);
  await graphNameField(page).fill('');
  await expect(save(page)).toBeDisabled();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await answerDiscardQuestion(page, 'Discard');

  await dialogsClosed(page);
  expect(await storedGraphs(page)).toEqual(data.GRAPH);
});

test('closing an unchanged graph asks nothing', async ({ page }) => {
  await startWithGraphs(page);

  await openEdit(page, GRAPHS.turbo);
  await page.getByRole('button', { name: 'Close', exact: true }).click();

  await dialogsClosed(page);
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
});

test('an archived graph is edited from the archive and stays there', async ({
  page,
}) => {
  await startWithGraphs(page);
  await graphArchiveRow(page).click();

  await openEdit(page, GRAPHS.archived);
  await graphNotesField(page).fill('Spring lever');
  await save(page).click();

  await expect(toast(page, 'Reference curve edited')).toBeVisible();
  await dialogsClosed(page);
  await expect.poll(() => graphNames(page)).toEqual([GRAPHS.archived]);
  expect(await storedGraph(page, GRAPHS.archived)).toMatchObject({
    note: 'Spring lever',
    finished: true,
  });
});
