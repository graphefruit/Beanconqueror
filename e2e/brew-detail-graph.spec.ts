import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { brewField, fillBrewField } from './support/brew-form';
import { graphBrewAction } from './support/brew-list';
import { detailBarButton, detailGroup, detailValue } from './support/details';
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

test('the brew details draw the graph, hide a line by its chip and maximize it', async ({
  page,
}) => {
  await openDetailsOfBrewWithGraph(page);

  const graph = graphOf(page);
  await graph.scrollIntoViewIfNeeded();
  await expect(graph.locator('.uplot canvas')).toBeVisible();
  // Average and peak flow below the graph.
  const curve = detailGroup(page, 'Graph');
  await expect(detailValue(page, 'Average flow', curve)).toHaveText(
    /^[\d.]+\sg\/s$/,
  );
  await expect(detailValue(page, 'Peak flow', curve)).toHaveText(
    /^[\d.]+\sg\/s$/,
  );

  const weight = curve
    .locator('app-brew-graph-view')
    .getByRole('button', { name: 'Weight', exact: true });
  await expect(weight).toHaveAttribute('aria-pressed', 'true');
  await weight.click();
  await expect(weight).toHaveAttribute('aria-pressed', 'false');
  await expect(graph).not.toHaveAccessibleName(/Weight \(g\)/);
  // The time slider belongs to the maximized graph only.
  await expect(
    curve.locator('app-brew-graph-view').getByRole('slider'),
  ).toHaveCount(0);

  const maximize = curve.getByRole('button', { name: 'Enlarge graph' });
  await maximize.click();
  const large = page.locator('app-graph-detail');
  await expect(
    large
      .getByRole('img', { name: /^Flow profile graph\./ })
      .locator('.uplot canvas'),
  ).toBeVisible();
  const slider = large.getByRole('slider', { name: 'Time slider' });
  await slider.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('PageUp');
  await expect(large.locator('ion-badge')).toHaveText('5.1s');
  await expect(slider).toHaveAttribute('aria-valuetext', /^5\.1 s, /);

  await large.getByRole('button', { name: 'Close' }).click();
  await expect(large).toHaveCount(0);
  // Keyboard and screen reader users go on where they left the details.
  await expect(maximize).toBeFocused();
  await expect(graph.locator('.uplot canvas')).toBeVisible();
});

test('the brew details still draw the graph after the brew is edited', async ({
  page,
}) => {
  await openDetailsOfBrewWithGraph(page);
  await expect(graphOf(page).locator('.uplot canvas')).toBeAttached();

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
  await expect(graph.locator('.uplot canvas')).toBeVisible();
  await expect(
    detailGroup(page, 'Graph').getByRole('button', { name: 'Enlarge graph' }),
  ).toBeVisible();
});
