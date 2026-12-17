import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { openFromProfile } from './support/profile';
import { seedDatabase } from './support/seed';
import { generateDataSet } from './support/synthetic-data';
import { mainTabName } from './support/texts';
import { scrollToEnd, VIRTUAL_LIST } from './support/virtual-list';

/**
 * Once the large title of a list has scrolled away, the bar names the list;
 * chosen, it leads back to the top, onto the large title.
 */
const LISTS: {
  title: string;
  page: string;
  open: (page: Page) => Promise<void>;
}[] = [
  {
    title: 'Beans',
    page: 'beans',
    open: (page) =>
      page.getByRole('tab', { name: mainTabName('Beans') }).click(),
  },
  {
    title: 'Brews',
    page: 'brew',
    open: (page) =>
      page.getByRole('tab', { name: mainTabName('Brews') }).click(),
  },
  {
    title: 'Preparations',
    page: 'preparation',
    open: (page) => openFromProfile(page, 'Preparations'),
  },
];

for (const list of LISTS) {
  test(`${list.page}: the bar names the list once its title has scrolled away`, async ({
    page,
  }) => {
    const data = generateDataSet({
      brews: 30,
      beans: 30,
      endDate: new Date('2026-11-01T18:00:00Z'),
    });
    // Low enough that the few preparation methods scroll, too.
    await page.setViewportSize({ width: 390, height: 560 });
    await seedDatabase(page, data);
    await page.goto('/');
    await list.open(page);
    const heading = page
      .locator(list.page)
      .getByRole('heading', { level: 1, name: list.title, exact: true });
    const bar = page
      .locator(`${list.page} ion-header`)
      .getByRole('button', { name: `${list.title}. Back to top` });
    await expect(heading).toBeVisible();
    await expect(bar).toBeHidden();

    await scrollToEnd(page.locator(list.page).locator(VIRTUAL_LIST).first());
    await expect(bar).toBeVisible();

    await bar.click();
    await expect(heading).toBeFocused();
    await expect(heading).toBeInViewport();
    await expect(bar).toBeHidden();
  });
}
