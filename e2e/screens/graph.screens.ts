import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { dialogsClosed } from '../support/beans';
import {
  cardGraph,
  createGraphDataSet,
  graphAction,
  graphArchiveRow,
  graphCard,
  GRAPHS,
  openGraphCard,
  openGraphMenu,
  startWithGraphs,
} from '../support/graphs';

/** The screens of the reference curves, for `pnpm e2e:screens` (see playwright.screens.config.ts). */

const shot = (page: Page, name: string) =>
  expect(page).toHaveScreenshot(`${name}.png`);

async function closeDialog(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await dialogsClosed(page);
}

test('reference curves and dialogs', async ({ page }) => {
  await startWithGraphs(page);
  await shot(page, 'list-current');

  await openGraphCard(page, GRAPHS.turbo);
  const card = graphCard(page, GRAPHS.turbo);
  await expect(cardGraph(card).locator('.uplot canvas').first()).toBeVisible();
  await shot(page, 'card-open');

  await openGraphMenu(page, GRAPHS.turbo);
  await expect(
    page.getByRole('menuitem', { name: 'Delete', exact: true }),
  ).toBeVisible();
  await shot(page, 'card-menu');
  await closeDialog(page);

  await cardGraph(card).click();
  const detail = page.locator('app-graph-detail');
  await expect(detail.locator('.uplot canvas').first()).toBeVisible();
  await shot(page, 'detail');
  await detail.getByRole('button', { name: 'Close' }).click();
  await dialogsClosed(page);

  await graphAction(page, GRAPHS.turbo, 'Edit');
  await page
    .getByRole('button', { name: 'Close', exact: true })
    .click({ trial: true });
  await expect(
    page.locator('app-graph-edit .uplot canvas').first(),
  ).toBeVisible();
  await shot(page, 'edit');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await dialogsClosed(page);

  await page.getByRole('button', { name: 'Add reference curve' }).click();
  await page
    .getByRole('button', { name: 'Close', exact: true })
    .click({ trial: true });
  await shot(page, 'add');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await dialogsClosed(page);

  await graphArchiveRow(page).click();
  await shot(page, 'list-archive');
});

test('no reference curve yet', async ({ page }) => {
  await startWithGraphs(page, { ...createGraphDataSet(), GRAPH: [] });
  await shot(page, 'list-empty');
});
