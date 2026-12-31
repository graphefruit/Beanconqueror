import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { dialogsClosed } from './support/beans';
import { answerDiscardQuestion } from './support/discard';
import {
  cardGraph,
  createGraphDataSet,
  graphCard,
  graphNameField,
  graphNames,
  graphNotesField,
  GRAPHS,
  startWithGraphs,
  storedGraphs,
} from './support/graphs';
import { readStoredValue } from './support/stored-values';
import { toast } from './support/toast';

/**
 * Characterization of adding a graph as it works today. Instead of a file picker the browser
 * build takes a bundled flow profile on "Upload reference curve"; it cannot write the flow file, so the
 * graph is stored without its path.
 */

async function openAddGraph(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Add reference curve' }).click();
  // A trial click waits until the sheet has finished sliding in.
  await page
    .getByRole('button', { name: 'Close', exact: true })
    .click({ trial: true });
}

const save = (page: Page) => page.getByRole('button', { name: 'Save' });
const upload = (page: Page) =>
  page.getByRole('button', { name: 'Upload reference curve' });

test('a graph is added with its name, note and an uploaded profile', async ({
  page,
}) => {
  const data = createGraphDataSet();
  await startWithGraphs(page, data);

  await openAddGraph(page);
  await expect(
    page.getByRole('heading', { name: 'Add reference curve' }),
  ).toBeVisible();
  await expect(
    page.getByText('Import a .JSON file that you can download', {
      exact: false,
    }),
  ).toBeVisible();
  await expect(save(page)).toBeDisabled();

  await graphNameField(page).fill('Slayer');
  // A name alone is not enough: the graph needs its profile.
  await expect(save(page)).toBeDisabled();
  await graphNotesField(page).fill('Long preinfusion');
  await upload(page).click();

  await expect(upload(page)).toHaveCount(0);
  const preview = page.getByRole('button', { name: 'Show graph' });
  await expect(preview).toBeVisible();
  await expect(save(page)).toBeEnabled();

  await preview.click();
  const detail = page.locator('app-graph-detail');
  await expect(
    detail
      .getByRole('img', { name: /^Flow profile graph\./ })
      .locator('.uplot canvas'),
  ).toBeVisible();
  await detail.getByRole('button', { name: 'Close' }).click();
  await expect(detail).toHaveCount(0);

  await save(page).click();

  await expect(toast(page, 'Reference curve added')).toBeVisible();
  await dialogsClosed(page);
  await expect
    .poll(() => graphNames(page))
    .toEqual([GRAPHS.blooming, GRAPHS.empty, 'Slayer', GRAPHS.turbo]);
  // Known gap of the browser build: without the flow path the card shows no graph.
  await expect(cardGraph(graphCard(page, 'Slayer'))).toHaveCount(0);

  const device = await readStoredValue<{ device_id: string }>(page, 'DEVICE');
  const stored = await storedGraphs(page);
  expect(stored.slice(0, -1)).toEqual(data.GRAPH);
  expect(stored.at(-1)).toEqual({
    name: 'Slayer',
    note: 'Long preinfusion',
    flow_profile: '',
    finished: false,
    config: {
      uuid: expect.any(String),
      unix_timestamp: expect.any(Number),
      created_at: expect.any(Number),
      updated_at: expect.any(Number),
      rev: 1,
      updated_by: device?.device_id,
    },
  });
});

test('"Delete graph" takes the uploaded profile back', async ({ page }) => {
  await startWithGraphs(page);

  await openAddGraph(page);
  await graphNameField(page).fill('Slayer');
  await upload(page).click();
  await expect(save(page)).toBeEnabled();

  await page.getByRole('button', { name: 'Remove curve' }).click();

  await expect(page.getByRole('button', { name: 'Show graph' })).toHaveCount(0);
  await expect(upload(page)).toBeVisible();
  await expect(save(page)).toBeDisabled();
});

test('closing asks first, keeps name and file on "Keep editing" and adds nothing', async ({
  page,
}) => {
  const data = createGraphDataSet();
  await startWithGraphs(page, data);

  await openAddGraph(page);
  await graphNameField(page).fill('Slayer');
  await upload(page).click();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await answerDiscardQuestion(page, 'Keep editing');
  await expect(graphNameField(page)).toHaveValue('Slayer');
  await expect(page.getByRole('button', { name: 'Show graph' })).toBeVisible();

  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await answerDiscardQuestion(page, 'Discard');

  await dialogsClosed(page);
  expect(await storedGraphs(page)).toEqual(data.GRAPH);
  await expect
    .poll(() => graphNames(page))
    .toEqual([GRAPHS.blooming, GRAPHS.empty, GRAPHS.turbo]);
});
