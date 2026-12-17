import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { brewAction } from '../support/brew-form';
import {
  cuppingPage,
  cuppingSheet,
  flavorSheet,
  openBeanCupping,
  openBrewCupping,
  SEEDED_CUPPING,
  SEEDED_FLAVOR,
  startForCupping,
} from '../support/cupping';
import { detailDefinition, detailGroup } from '../support/details';

/** The screens of the cupping page, its aroma sheet and the sheet that shows it, for `pnpm e2e:screens`. */

const shot = (page: Page, name: string) =>
  expect(page).toHaveScreenshot(`${name}.png`);

const CUPPED = { cupping: SEEDED_CUPPING, cupped_flavor: SEEDED_FLAVOR };

test('cupping page of a brew', async ({ page }) => {
  await startForCupping(page, { brew: CUPPED });
  await openBrewCupping(page);
  await shot(page, 'brew-page');
  await cuppingPage(page)
    .getByRole('button', { name: 'Add aromas/flavors' })
    .click();
  await expect(flavorSheet(page)).toBeVisible();
  await shot(page, 'aroma-sheet');
});

test('cupping page of a brew never cupped', async ({ page }) => {
  await startForCupping(page);
  await openBrewCupping(page);
  await shot(page, 'empty-page');
});

test('cupping page of a bean', async ({ page }) => {
  await startForCupping(page, { bean: CUPPED });
  await openBeanCupping(page);
  await shot(page, 'bean-page');
});

test('cupping of a brew in its details', async ({ page }) => {
  await startForCupping(page, { brew: CUPPED });
  await brewAction(page, 'Details');
  await detailDefinition(page, 'Tasting', detailGroup(page, 'Result'))
    .getByRole('button')
    .click();
  await expect(cuppingSheet(page)).toBeVisible();
  await shot(page, 'view-sheet');
});
