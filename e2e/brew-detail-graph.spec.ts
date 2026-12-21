import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { brewField, fillBrewField } from './support/brew-form';
import { graphBrewAction } from './support/brew-list';
import { detailBarButton, detailGroup, detailValue } from './support/details';
import { cursorTime, drawnChart, largeGraph } from './support/graphs';
import { seedDatabase } from './support/seed';
import { generateDataSet, isOpenBrew } from './support/synthetic-data';

/**
 * The graph in the brew details is drawn by uPlot, and maximizing it opens
 * the large graph of the brew. The browser build reads a bundled sample
 * profile for every stored path, so no flow file is needed.
 */

async function openDetailsOfBrewWithGraph(page: Page): Promise<void> {
  const data = generateDataSet({ brews: 3, beans: 2, archivedBeanShare: 0 });
  const withGraph = data.BREWS.find((brew) => isOpenBrew(data, brew));
  expect(withGraph).toBeDefined();
  data.BREWS.forEach((brew) => {
    brew.flow_profile =
      brew === withGraph ? `brews/${brew.config.uuid}_flow_profile.json` : '';
  });
  await seedDatabase(page, data);
  await page.goto('/');
  await expect(page).toHaveURL(/\/home\/dashboard$/);
  await page.evaluate(() => {
    history.pushState({}, '', '/home/brews');
    dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect(page).toHaveURL(/\/home\/brews$/);

  await graphBrewAction(page, 'Details');
}

function graphOf(page: Page) {
  return detailGroup(page, 'Graph')
    .locator('app-brew-graph-view')
    .getByRole('img', { name: /^Flow profile graph\./ });
}

test('the brew details draw the graph as the button that shows it large', async ({
  page,
}) => {
  await openDetailsOfBrewWithGraph(page);

  const graph = graphOf(page);
  await graph.scrollIntoViewIfNeeded();
  await expect(drawnChart(graph)).toBeVisible();
  // Average and peak flow below the graph.
  const curve = detailGroup(page, 'Graph');
  await expect(detailValue(page, 'Average flow', curve)).toHaveText(
    /^[\d.]+\sg\/s$/,
  );
  await expect(detailValue(page, 'Peak flow', curve)).toHaveText(
    /^[\d.]+\sg\/s$/,
  );
  // The embedded graph has neither chips nor a slider.
  await expect(
    curve.locator('app-brew-graph-view').getByRole('button'),
  ).toHaveCount(0);
  await expect(curve.getByRole('slider')).toHaveCount(0);

  const maximize = curve.getByRole('button', { name: /^Enlarge graph: / });
  await maximize.click();
  const large = largeGraph(page);
  await expect(
    drawnChart(large.getByRole('img', { name: /^Flow profile graph\./ })),
  ).toBeVisible();
  await large.getByRole('button', { name: 'Values', exact: true }).click();
  const slider = large.getByRole('slider', { name: 'Time slider' });
  await expect(slider).toBeFocused();
  // The values start at the end of the brew; with the bundled reference of
  // three minutes a key moves the cursor by five seconds.
  await expect(cursorTime(large)).toHaveText('0:17');
  await page.keyboard.press('ArrowLeft');
  await expect(cursorTime(large)).toHaveText('0:12');
  await expect(slider).toHaveAttribute('aria-valuetext', /^12\.\d s, /);

  await large.getByRole('button', { name: 'Close' }).click();
  await expect(large).toHaveCount(0);
  // Keyboard and screen reader users go on where they left the details.
  await expect(maximize).toBeFocused();
  await expect(drawnChart(graph)).toBeVisible();
});

test('the brew details still draw the graph after the brew is edited', async ({
  page,
}) => {
  await openDetailsOfBrewWithGraph(page);
  await expect(drawnChart(graphOf(page))).toBeAttached();

  await detailBarButton(page, 'Edit').click();
  const edit = page.locator('brew-edit');
  await expect(brewField(page, 'Dose (g)')).toBeVisible();
  await fillBrewField(page, 'Dose (g)', '21');
  await edit.getByRole('button', { name: 'Save' }).click();
  await expect(edit).toHaveCount(0);

  // The dose as the details write it, with its unit.
  await expect(
    detailValue(page, 'Dose → amount', detailGroup(page, 'Recipe')),
  ).toHaveText(/^21\sg\s→/);
  const graph = graphOf(page);
  await graph.scrollIntoViewIfNeeded();
  await expect(drawnChart(graph)).toBeVisible();
  await expect(
    detailGroup(page, 'Graph').getByRole('button', {
      name: /^Enlarge graph: /,
    }),
  ).toBeVisible();
});
