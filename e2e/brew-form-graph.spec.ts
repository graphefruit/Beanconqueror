import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import {
  leaveLiveView,
  openAddBrew,
  openLiveView,
  showBrewsTab,
  startBrew,
} from './support/brew-form';
import {
  brewFilterSheet,
  brewPropertyRow,
  brewPropertySheet,
  graphBrewAction,
} from './support/brew-list';
import type { Rgb } from './support/colour';
import { seedDatabase } from './support/seed';
import {
  generateDataSet,
  isOpenBrew,
  type SyntheticDataSet,
} from './support/synthetic-data';

/** Default line colours of the weight in the light theme. */
const WEIGHT: Rgb = [0x85, 0x74, 0x50];
const WEIGHT_REFERENCE: Rgb = [0xa0, 0x90, 0x7a];

/**
 * The live graph of the brew form shows a stored shot when a brew is edited
 * and a chosen reference under the live lines. The browser build simulates a
 * scale and reads a bundled sample profile for every stored path.
 */

async function startWith(page: Page, data: SyntheticDataSet): Promise<void> {
  await seedDatabase(page, data);
  await page.goto('/');
  await expect(page).toHaveURL(/\/home\/dashboard$/);
  await showBrewsTab(page);
}

async function startWithBrewWithGraph(page: Page): Promise<void> {
  const data = generateDataSet({ brews: 3, beans: 2, archivedBeanShare: 0 });
  const withGraph = data.BREWS.find((brew) => isOpenBrew(data, brew));
  expect(withGraph).toBeDefined();
  data.BREWS.forEach((brew) => {
    brew.flow_profile =
      brew === withGraph ? `brews/${brew.config.uuid}_flow_profile.json` : '';
  });
  await startWith(page, data);
}

function liveGraph(page: Page): Locator {
  return page.locator('brew-brewing-graph .uplot canvas').first();
}

/** Opens the sheet "Choose reference curve" from the form. */
async function openChooser(page: Page): Promise<Locator> {
  await page
    .getByRole('button', { name: 'Choose reference curve', exact: true })
    .click();
  return page.locator('app-reference-choice-sheet');
}

/** Where the card round a row begins and ends. */
function cardOf(row: Locator): Promise<{ top: number; bottom: number }> {
  return row.evaluate((element) => {
    const root = element.getRootNode();
    const item = root instanceof ShadowRoot ? root.host : element;
    const card = item.closest('ion-list');
    if (!card) {
      throw new Error('The row is in no card.');
    }
    const { top, bottom } = card.getBoundingClientRect();
    return { top, bottom };
  });
}

interface Trace {
  /** Pixels drawn in about the colour. */
  count: number;
  /** Changes with the place of any of them. */
  hash: number;
}

/** The pixels of the canvas drawn in about the given colour. */
function trace(canvas: Locator, colour: Rgb): Promise<Trace> {
  return canvas.evaluate((element, [r, g, b]) => {
    const canvasEl = element as HTMLCanvasElement;
    const context = canvasEl.getContext('2d');
    if (!context) {
      return { count: 0, hash: 0 };
    }
    const { data } = context.getImageData(
      0,
      0,
      canvasEl.width,
      canvasEl.height,
    );
    let count = 0;
    let hash = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (
        data[i + 3] > 200 &&
        Math.abs(data[i] - r) < 12 &&
        Math.abs(data[i + 1] - g) < 12 &&
        Math.abs(data[i + 2] - b) < 12
      ) {
        count++;
        hash = (hash * 31 + i) | 0;
      }
    }
    return { count, hash };
  }, colour);
}

async function pixelsIn(canvas: Locator, colour: Rgb): Promise<number> {
  return (await trace(canvas, colour)).count;
}

test('editing a brew draws its stored shot in the brew form', async ({
  page,
}) => {
  await startWithBrewWithGraph(page);

  await graphBrewAction(page, 'Edit');

  const canvas = liveGraph(page);
  await canvas.scrollIntoViewIfNeeded();
  await expect(canvas).toBeVisible({ timeout: 10_000 });
  await expect
    .poll(() => pixelsIn(canvas, WEIGHT), { timeout: 10_000 })
    .toBeGreaterThan(50);
});

test('a chosen reference is drawn under the live graph', async ({ page }) => {
  await startWithBrewWithGraph(page);
  await openAddBrew(page);

  const canvas = liveGraph(page);
  await canvas.scrollIntoViewIfNeeded();
  await expect(canvas).toBeVisible({ timeout: 10_000 });
  const before = await pixelsIn(canvas, WEIGHT_REFERENCE);

  const chooser = await openChooser(page);
  await expect(
    chooser.getByRole('heading', { level: 1, name: 'Choose reference curve' }),
  ).toBeVisible();
  // A tap takes the curve and closes; "None" comes first.
  await chooser.getByRole('radio').nth(1).click();
  await expect(chooser).toBeHidden();

  await expect
    .poll(() => pixelsIn(canvas, WEIGHT_REFERENCE), { timeout: 10_000 })
    .toBeGreaterThan(before + 30);
});

test('a reference is found by the grinder of its brew', async ({ page }) => {
  const data = generateDataSet({ brews: 3, beans: 2, archivedBeanShare: 0 });
  const [first, ...others] = data.BREWS.filter((brew) =>
    isOpenBrew(data, brew),
  );
  data.MILL.push({
    ...data.MILL[0],
    name: 'Lever grinder',
    finished: false,
    config: { ...data.MILL[0].config, uuid: 'lever-grinder' },
  });
  first.mill = 'lever-grinder';
  for (const brew of [first, ...others]) {
    brew.flow_profile = `brews/${brew.config.uuid}_flow_profile.json`;
  }
  expect(others.length).toBeGreaterThan(0);
  await startWith(page, data);
  await openAddBrew(page);
  const canvas = liveGraph(page);
  await canvas.scrollIntoViewIfNeeded();
  await expect(canvas).toBeVisible({ timeout: 10_000 });
  const before = await pixelsIn(canvas, WEIGHT_REFERENCE);
  const chooser = await openChooser(page);
  const all = chooser.getByRole('radiogroup', { name: 'All', exact: true });

  await chooser.getByRole('button', { name: 'Filter', exact: true }).click();
  await brewPropertyRow(page, 'Grinder').click();
  await brewPropertySheet(page, 'Grinder')
    .getByRole('checkbox', { name: 'Lever grinder' })
    .click();
  await brewPropertySheet(page, 'Grinder')
    .getByRole('button', { name: 'Done', exact: true })
    .click();
  await brewFilterSheet(page)
    .getByRole('button', { name: /1 result$/ })
    .click();
  await expect(brewFilterSheet(page)).toBeHidden();

  await expect(
    chooser.getByRole('button', { name: /Lever grinder/ }),
  ).toBeVisible();
  await expect(all.getByRole('radio')).toHaveCount(1);
  await all.getByRole('radio').click();
  await expect(chooser).toBeHidden();
  await expect
    .poll(() => pixelsIn(canvas, WEIGHT_REFERENCE), { timeout: 10_000 })
    .toBeGreaterThan(before + 30);
});

test('a reference only the archive has is one tap away', async ({ page }) => {
  const data = generateDataSet({ brews: 3, beans: 2, archivedBeanShare: 0 });
  for (const brew of data.BREWS) {
    brew.flow_profile = `brews/${brew.config.uuid}_flow_profile.json`;
  }
  const archived = data.BREWS[0].bean;
  const bean = data.BEANS.find((one) => one.config.uuid === archived);
  if (!bean) {
    throw new Error('The first brew has no bean.');
  }
  bean.name = 'Archived lot';
  bean.finished = true;
  await startWith(page, data);
  await openAddBrew(page);
  const chooser = await openChooser(page);
  await chooser.getByRole('searchbox').fill('Archived lot');

  // The main button looks as on every page: a pill in the letters of the rows.
  const withArchive = chooser.getByRole('button', {
    name: 'Including archive',
    exact: true,
  });
  await expect(withArchive).toBeVisible();
  const look = await withArchive.evaluate((element) => {
    const { borderRadius, fontWeight, letterSpacing } =
      getComputedStyle(element);
    const { height } = element.getBoundingClientRect();
    return {
      fontWeight,
      letterSpacing,
      pill: parseFloat(borderRadius) >= height / 2,
    };
  });
  expect(look).toEqual({
    fontWeight: '600',
    letterSpacing: 'normal',
    pill: true,
  });

  await withArchive.click();
  const last = chooser
    .getByRole('radiogroup', { name: 'All', exact: true })
    .getByRole('radio')
    .last();
  await expect(last).toBeVisible();
  // The way to add a curve is a card of its own, not one more row of "All".
  const add = chooser.getByRole('button', { name: /^Add reference curve/ });
  await expect
    .poll(async () => {
      const [row, card] = await Promise.all([cardOf(last), cardOf(add)]);
      return Math.round(card.top - row.bottom);
    })
    .toBeGreaterThanOrEqual(12);
});

test('the maximized graph goes on with the running brew and gives the form its graph back', async ({
  page,
}) => {
  await startWithBrewWithGraph(page);
  await openAddBrew(page);
  await expect(liveGraph(page)).toBeAttached({ timeout: 10_000 });

  // The browser build feeds simulated scale weights while the timer runs.
  await startBrew(page);
  await openLiveView(page);

  const maximized = page.locator('brew-flow');
  const large = maximized.locator('.uplot canvas').first();
  await expect(large).toBeVisible({ timeout: 10_000 });
  // Drawn as well, from the same samples, behind the maximized view.
  await expect(liveGraph(page)).toBeAttached();
  // New samples move the line, and as the weight grows its axis grows and
  // squeezes the line: the count of its pixels may go either way.
  const drawn = await trace(large, WEIGHT);
  await expect
    .poll(() => trace(large, WEIGHT), { timeout: 10_000 })
    .not.toEqual(drawn);
  await expect
    .poll(() => pixelsIn(large, WEIGHT), { timeout: 10_000 })
    .toBeGreaterThan(50);

  await leaveLiveView(page);
  await expect(maximized).toHaveCount(0);
  const graph = page.locator('brew-brewing-graph .uplot').first();
  await expect(graph).toBeVisible();
  // The graph of the form keeps the width of its container.
  const [own, container] = await graph.evaluate((element) => [
    element.getBoundingClientRect().width,
    element.parentElement?.parentElement?.getBoundingClientRect().width ?? 0,
  ]);
  expect(Math.abs(own - container)).toBeLessThanOrEqual(2);
});
