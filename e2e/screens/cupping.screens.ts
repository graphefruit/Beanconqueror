import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { dialogsClosed } from '../support/beans';
import { brewAction } from '../support/brew-form';
import {
  cuppingScore,
  flavorPicker,
  openBeanCupping,
  openBrewCupping,
  openFlavorPicker,
  SEEDED_CUPPING,
  SEEDED_FLAVOR,
  showCuppingRadar,
  startForCupping,
} from '../support/cupping';

/** The screens of the tasting dialog and its aroma picker, for `pnpm e2e:screens`. */

const shot = (page: Page, name: string) =>
  expect(page).toHaveScreenshot(`${name}.png`);

/** Lets the radar take its values (a second's debounce) and finish drawing them. */
async function radarDrawn(page: Page): Promise<void> {
  await showCuppingRadar(page);
  await page.clock.runFor(2_000);
}

const CUPPED = { cupping: SEEDED_CUPPING, cupped_flavor: SEEDED_FLAVOR };

test('tasting dialog of a brew', async ({ page }) => {
  await startForCupping(page, { brew: CUPPED });
  await openBrewCupping(page);
  await shot(page, 'brew-aroma');

  await openFlavorPicker(page);
  await shot(page, 'picker');
  const search = flavorPicker(page).getByRole('searchbox', {
    name: 'Search flavors',
  });
  await search.fill('apple');
  await expect(
    flavorPicker(page).getByRole('checkbox', { name: 'Lime', exact: true }),
  ).toHaveCount(0);
  // The clear button's cross is drawn a pixel differently from one run to the next.
  await expect(page).toHaveScreenshot('picker-search.png', {
    mask: [flavorPicker(page).locator('.searchbar-clear-button')],
  });
  await flavorPicker(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(flavorPicker(page)).toHaveCount(0);

  await radarDrawn(page);
  await expect(cuppingScore(page)).toHaveText('Score: 75.5');
  await shot(page, 'brew-radar');
  await page.locator('brew-cupping ion-content').evaluate(async (content) => {
    await (
      content as HTMLElement & { scrollToBottom: () => Promise<void> }
    ).scrollToBottom();
  });
  await shot(page, 'brew-radar-notes');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await dialogsClosed(page);
});

test('tasting dialog of a brew that was never tasted', async ({ page }) => {
  await startForCupping(page);
  await openBrewCupping(page);
  await shot(page, 'empty-aroma');
  await radarDrawn(page);
  await shot(page, 'empty-radar');
});

test('tasting dialog of a bean', async ({ page }) => {
  await startForCupping(page, { bean: CUPPED });
  await openBeanCupping(page);
  await shot(page, 'bean-aroma');
  await radarDrawn(page);
  await shot(page, 'bean-radar');
});

test('details of a tasted brew', async ({ page }) => {
  await startForCupping(page, { brew: CUPPED });
  await brewAction(page, 'Details');
  await expect(
    page.locator('brew-detail').getByRole('heading', { name: 'Tasting' }),
  ).toBeAttached();
  await page.clock.runFor(2_000);
  await page.locator('brew-detail ion-content').evaluate(async (content) => {
    await (
      content as HTMLElement & { scrollToBottom: () => Promise<void> }
    ).scrollToBottom();
  });
  await page.clock.runFor(2_000);
  await shot(page, 'detail-cupping');
});
