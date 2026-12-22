import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { graphBrewAction } from './support/brew-list';
import {
  cardGraph,
  cursorTime,
  drawnChart,
  graphCard,
  largeGraph,
  openGraphCard,
  viewSheet,
} from './support/graphs';
import { seedDatabase } from './support/seed';
import { generateDataSet, isOpenBrew } from './support/synthetic-data';

/**
 * The large graph of a brew or of a stored graph is drawn by uPlot. The
 * browser build reads a bundled sample profile for every stored path, and a
 * bundled reference for a brew, so no flow file is needed.
 */

async function start(page: Page): Promise<void> {
  const data = generateDataSet({ brews: 3, beans: 2, archivedBeanShare: 0 });
  const withGraph = data.BREWS.find((brew) => isOpenBrew(data, brew));
  expect(withGraph).toBeDefined();
  data.BREWS.forEach((brew) => {
    brew.flow_profile =
      brew === withGraph ? `brews/${brew.config.uuid}_flow_profile.json` : '';
  });
  const graphs = [
    {
      name: 'Turbo',
      note: '',
      flow_profile: 'graphs/turbo_flow_profile.json',
      finished: false,
      config: { uuid: 'graph-0', unix_timestamp: 1_761_000_000 },
    },
  ];
  await seedDatabase(page, { ...data, GRAPH: graphs });
  await page.goto('/');
  await expect(page).toHaveURL(/\/home\/dashboard$/);
}

/** Shows a screen the way the router does, without a reload. */
async function show(page: Page, route: string): Promise<void> {
  await page.evaluate((path) => {
    history.pushState({}, '', path);
    dispatchEvent(new PopStateEvent('popstate'));
  }, route);
  await expect(page).toHaveURL(new RegExp(`${route}$`));
}

test('the graph of a brew opens calm; "View" hides a line, "Values" shows the slider, which says the values', async ({
  page,
}) => {
  await start(page);
  await show(page, '/home/brews');

  await graphBrewAction(page, 'Show graph');

  const detail = largeGraph(page);
  await expect(detail.getByRole('heading', { level: 1 })).toBeFocused();
  const graph = detail.getByRole('img', { name: /^Flow profile graph\./ });
  await expect(drawnChart(graph)).toBeVisible();
  // Calm: no cursor and no slider until the values are asked for.
  const values = detail.getByRole('button', { name: 'Values', exact: true });
  await expect(values).toHaveAttribute('aria-pressed', 'false');
  await expect(detail.getByRole('slider')).toHaveCount(0);
  await expect(detail.getByRole('button', { name: 'Share' })).toBeVisible();

  await detail.getByRole('button', { name: 'View' }).click();
  const sheet = viewSheet(page);
  const weight = sheet.getByRole('checkbox', { name: 'Weight', exact: true });
  await expect(weight).toBeChecked();
  await weight.click();
  await expect(weight).not.toBeChecked();
  await expect(sheet.getByText('Graph only')).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(graph).not.toHaveAccessibleName(/Weight \(g\)/);

  await values.click();
  await expect(values).toHaveAttribute('aria-pressed', 'true');
  const slider = detail.getByRole('slider', { name: 'Time slider' });
  await expect(slider).toBeFocused();
  // The values start at the end of the brew; with the bundled reference of
  // three minutes a key moves the cursor by five seconds.
  await expect(cursorTime(detail)).toHaveText('0:17');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(cursorTime(detail)).toHaveText('0:07');
  await expect(slider).toHaveAttribute(
    'aria-valuetext',
    /^7\.\d s, Flow \(smoothed\): [\d.]+ g\/s/,
  );
  await expect(slider).not.toHaveAttribute('aria-valuetext', /Weight:/);
  await detail.getByRole('button', { name: 'Forward 5 seconds' }).click();
  await expect(cursorTime(detail)).toHaveText('0:12');

  await detail.getByRole('button', { name: 'Hide values' }).click();
  await expect(values).toBeFocused();
  await expect(detail.getByRole('slider')).toHaveCount(0);

  await detail.getByRole('button', { name: 'Close' }).click();
  await expect(detail).toHaveCount(0);
});

test('the graph library opens a stored graph large', async ({ page }) => {
  await start(page);
  await show(page, '/home/profile/graph');

  await openGraphCard(page, 'Turbo');
  await cardGraph(graphCard(page, 'Turbo')).click();

  const detail = largeGraph(page);
  await expect(
    drawnChart(detail.getByRole('img', { name: /^Flow profile graph\./ })),
  ).toBeVisible();
  await expect(detail.getByRole('heading', { name: 'Turbo' })).toBeVisible();
  // A stored graph is not shared from here.
  await expect(detail.getByRole('button', { name: 'Share' })).toHaveCount(0);
  await detail.getByRole('button', { name: 'Values', exact: true }).click();
  await expect(
    detail.getByRole('slider', { name: 'Time slider' }),
  ).toBeVisible();

  await detail.getByRole('button', { name: 'Close' }).click();
  await expect(detail).toHaveCount(0);
});
