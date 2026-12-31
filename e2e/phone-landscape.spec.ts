import { expect, test } from './fixtures';
import { startWithFirstBrew } from './support/first-brew';
import { startWithSkippedFirstRun } from './support/first-run';
import {
  measureLayout,
  measureSheet,
  openBeanMenuSheet,
  waitForAnimations,
} from './support/layout';

/**
 * A phone in landscape (pixel-7-landscape-chromium project) is wider than 768px like a
 * portrait tablet, but keeps its phone layout: no centred column and full-width sheets.
 */

test('home keeps the phone layout instead of the tablet column', async ({
  page,
}) => {
  await startWithSkippedFirstRun(page);
  await expect(page.getByRole('button', { name: 'New brew' })).toBeVisible();
  await waitForAnimations(page);

  const layout = await measureLayout(page);
  expect(layout.overflowing, 'horizontal scrolling').toEqual([]);
  const left = Math.min(...layout.blocks.map((block) => block.left));
  const right = Math.max(...layout.blocks.map((block) => block.right));
  // The tablet column would hold the content to --bq-content-max-width.
  expect(right - left).toBeGreaterThan(layout.maxWidth + 1);
});

test('a sheet stands in the middle, at most 600 wide', async ({ page }) => {
  await startWithFirstBrew(page);
  await openBeanMenuSheet(page);

  const panel = await measureSheet(page);
  expect(panel.width).toBe(600);
  expect(panel.left).toBeCloseTo((panel.viewportWidth - 600) / 2, 0);
});
