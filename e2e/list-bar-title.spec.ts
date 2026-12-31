import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { openFromProfile } from './support/profile';
import { seedDatabase } from './support/seed';
import { generateDataSet } from './support/synthetic-data';
import { mainTabName } from './support/texts';
import { scrollToEnd, VIRTUAL_LIST } from './support/virtual-list';

/**
 * The bar of a list holds its title, at the top and scrolled. Once the search
 * below it has scrolled away, a tap on the title leads back to the top. One red
 * line ends the dark head: below the search, then below the bar.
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

/** Where the red line of the head lies in the page: below the search or the bar. */
function redLine(page: Locator): Promise<string> {
  return page.evaluate((root) => {
    const at = (element: Element | null, name: string) => {
      const line = element ? getComputedStyle(element, '::after') : undefined;
      return line && line.content !== 'none' && line.display !== 'none'
        ? [`${name} ${line.height} ${line.backgroundColor}`]
        : [];
    };
    const row = root.querySelector('.search-row');
    const inSight =
      row &&
      row.getBoundingClientRect().bottom >
        root.querySelector('ion-header')!.getBoundingClientRect().bottom;
    return [
      ...at(root.querySelector('ion-header'), 'bar'),
      ...(inSight ? at(row, 'search') : []),
    ].join(', ');
  });
}

const RED = '2px rgb(199, 53, 69)';

for (const list of LISTS) {
  test(`${list.page}: the bar names the list and leads back to its top once the search has scrolled away`, async ({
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
    const root = page.locator(list.page);
    await expect(heading).toBeVisible();
    await expect(bar).toBeHidden();
    await expect.poll(() => redLine(root)).toBe(`search ${RED}`);

    await scrollToEnd(page.locator(list.page).locator(VIRTUAL_LIST).first());
    await expect(bar).toBeVisible();
    await expect(heading).toBeVisible();
    await expect.poll(() => redLine(root)).toBe(`bar ${RED}`);

    await bar.click();
    await expect(heading).toBeFocused();
    await expect(heading).toBeInViewport();
    await expect(bar).toBeHidden();
    await expect.poll(() => redLine(root)).toBe(`search ${RED}`);
  });
}
