import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { dialogsClosed, showTab } from '../support/beans';
import {
  createGraphDataSet,
  graphAction,
  graphCard,
  GRAPHS,
  graphSegment,
  openGraphMenu,
  startWithGraphs,
} from '../support/graphs';

/** The screens of the graph library, for `pnpm e2e:screens` (see playwright.screens.config.ts). */

const shot = (page: Page, name: string) =>
  expect(page).toHaveScreenshot(`${name}.png`);

async function closeDialog(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await dialogsClosed(page);
}

/** Waits until the small graphs of the cards on screen are drawn. */
async function graphsDrawn(page: Page): Promise<void> {
  for (const name of [GRAPHS.blooming, GRAPHS.turbo]) {
    await expect(
      graphCard(page, name).locator('.uplot canvas').first(),
    ).toBeVisible();
  }
}

test('graph library and dialogs', async ({ page }) => {
  await startWithGraphs(page);
  await graphsDrawn(page);
  await shot(page, 'list-current');

  await openGraphMenu(page, GRAPHS.turbo);
  await expect(
    page.getByRole('menuitem', { name: 'Delete', exact: true }),
  ).toBeVisible();
  await shot(page, 'card-menu');
  await closeDialog(page);

  await graphCard(page, GRAPHS.turbo).locator('ion-card').click();
  const detail = page.locator('app-graph-detail');
  await expect(detail.locator('.uplot canvas').first()).toBeVisible();
  await shot(page, 'detail');
  await detail.getByRole('button', { name: 'Close' }).click();
  await dialogsClosed(page);

  await graphAction(page, GRAPHS.turbo, 'Edit');
  await page.getByRole('button', { name: 'Cancel' }).click({ trial: true });
  await expect(
    page.locator('app-graph-edit .uplot canvas').first(),
  ).toBeVisible();
  await shot(page, 'edit');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await dialogsClosed(page);

  await page.getByRole('button', { name: 'Add graph' }).click();
  await page.getByRole('button', { name: 'Cancel' }).click({ trial: true });
  await shot(page, 'add');
  await page.getByRole('button', { name: 'Upload graph' }).click();
  await expect(
    page.locator('app-graph-add .uplot canvas').first(),
  ).toBeVisible();
  await shot(page, 'add-with-profile');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await dialogsClosed(page);

  await graphAction(page, GRAPHS.turbo, 'Delete');
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await shot(page, 'delete-question');
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'No' })
    .click();
  await dialogsClosed(page);

  await showTab(graphSegment(page, 'Archive'));
  await expect(
    graphCard(page, GRAPHS.archived).locator('.uplot canvas').first(),
  ).toBeVisible();
  await shot(page, 'list-archive');
});

test('empty graph library', async ({ page }) => {
  await startWithGraphs(page, { ...createGraphDataSet(), GRAPH: [] });
  await shot(page, 'list-empty');
  await showTab(graphSegment(page, 'Archive'));
  await shot(page, 'list-archive-empty');
});
