import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { BEAN_TEST_NOW, beanCards, openBeansTab } from '../support/beans';
import { seedDatabase } from '../support/seed';
import { generateDataSet } from '../support/synthetic-data';

/**
 * The screens that show the brews of a bean or preparation method, for `pnpm e2e:screens`
 * (see playwright.screens.config.ts).
 */

const shot = (page: Page, name: string) =>
  expect(page).toHaveScreenshot(`${name}.png`);

test('brews of a bean and preparations to brew with', async ({ page }) => {
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(
    page,
    generateDataSet({
      brews: 60,
      beans: 6,
      endDate: new Date('2026-11-01T18:00:00Z'),
    }),
  );
  await page.goto('/');

  const brewsTab = page
    .getByRole('tablist')
    .filter({ has: page.getByRole('tab', { name: 'Home', exact: true }) })
    .getByRole('tab', { name: 'Brews' });
  await brewsTab.click();
  await expect(brewsTab).toHaveAttribute('aria-selected', 'true');
  const addBrew = page
    .getByRole('button', { name: 'New brew' })
    .filter({ visible: true });
  // Held down: the finger is lifted only after the sheet has opened.
  await addBrew.dispatchEvent('touchstart');
  await expect(page.getByText('Use last brew as preset')).toBeVisible();
  await shot(page, 'choose-preparation');

  // A new start rather than closing the sheet, which the held finger keeps open.
  await page.goto('/');
  await openBeansTab(page);
  await beanCards(page)
    .first()
    .getByRole('button', { name: /^More actions for / })
    .first()
    .click();
  await page.getByRole('menuitem', { name: 'Show brews', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Brews' })).toBeVisible();
  await shot(page, 'bean-brews');
});
