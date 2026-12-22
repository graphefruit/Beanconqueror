import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { brewCardHead, brewCardWithGraph } from './support/brew-list';
import { listCard, openListCard } from './support/list-cards';
import { seedDatabase } from './support/seed';
import { generateDataSet, isOpenBrew } from './support/synthetic-data';

/**
 * The small graph of a stored brew or graph is drawn by uPlot, inside a
 * picture named for screen readers. The browser build reads a bundled sample
 * profile for every stored path, so no flow file is needed.
 */

async function start(page: Page): Promise<void> {
  const data = generateDataSet({ brews: 3, beans: 2, archivedBeanShare: 0 });
  // One brew under "Current" has a flow profile.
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

function picture(scope: Locator): Locator {
  return scope.getByRole('img', { name: 'Flow profile graph' });
}

test('a brew card draws its graph once it is opened', async ({ page }) => {
  await start(page);
  await show(page, '/home/brews');

  const card = await brewCardWithGraph(page);
  await expect(card).toHaveCount(1);
  // A closed card shows no graph.
  await expect(picture(card)).toHaveCount(0);

  await brewCardHead(card).click();

  const graph = picture(card);
  await expect(graph).toBeInViewport();
  await expect(graph.locator('.uplot canvas')).toBeVisible();
});

test('the reference curves draw a stored curve once its card is opened', async ({
  page,
}) => {
  await start(page);
  await show(page, '/home/profile/graph');

  const card = listCard(page, 'Turbo');
  await expect(picture(card)).toHaveCount(0);
  await openListCard(page, 'Turbo');
  await expect(
    card
      .getByRole('button', { name: 'Enlarge graph: Turbo' })
      .locator('.uplot canvas'),
  ).toBeVisible();
});
