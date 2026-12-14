import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { startWithBeans } from './support/beans';
import { brewCardHead, brewCards } from './support/brew-list';
import { seedDatabase } from './support/seed';
import { generateDataSet } from './support/synthetic-data';
import { isUncovered, VIRTUAL_LIST } from './support/virtual-list';

/**
 * A phone in landscape (pixel-7-landscape-chromium project) leaves little room below the tabs
 * and the search of a list. They stay outside the part that scrolls, so the element a screen
 * reader or the keyboard moves to is scrolled into that part and never lies under them.
 */

function list(page: Page): Locator {
  return page.locator(VIRTUAL_LIST).filter({ visible: true });
}

/**
 * Scrolls the list until the top of `target` lies `offset` px below the top of the page's
 * content (negative: above it, cut off).
 */
async function placeBelowContentTop(
  target: Locator,
  offset: number,
): Promise<void> {
  await target.evaluate((element, below) => {
    const content = element.closest('ion-content')!;
    const scroller =
      content.shadowRoot!.querySelector<HTMLElement>('.inner-scroll')!;
    const top = content.getBoundingClientRect().top;
    scroller.scrollTop += element.getBoundingClientRect().top - top - below;
  }, offset);
}

/**
 * TalkBack scrolls the element it moves to into the scrolling box, as `scrollIntoView` does,
 * without regard to anything that lies over that box. The heading of a card lies on its left,
 * clear of the add button.
 */
async function expectShownWhenReached(target: Locator): Promise<void> {
  for (const offset of [-10, 10]) {
    await placeBelowContentTop(target, offset);
    await target.evaluate((element) =>
      element.scrollIntoView({ block: 'nearest' }),
    );
    await expect.poll(() => isUncovered(target)).toBe(true);
  }
}

test('a brew reached by a screen reader is not hidden under the tabs and search', async ({
  page,
}) => {
  await seedDatabase(
    page,
    generateDataSet({
      brews: 60,
      beans: 10,
      endDate: new Date('2026-11-01T18:00:00Z'),
    }),
  );
  await page.goto('/');
  await page.getByRole('tab', { name: 'Brews', exact: true }).click();
  // The title and the search scroll with the list (V5 T3); only the bar stays.
  const cards = brewCards(page);
  await expect(cards.first()).toBeVisible();

  await expectShownWhenReached(brewCardHead(cards.nth(1)));
});

test('a bean reached by a screen reader is not hidden under the tabs and search', async ({
  page,
}) => {
  await startWithBeans(page, { extraBeans: 20 });
  const heading = list(page)
    .locator('bean-information')
    .nth(1)
    .getByRole('heading', { level: 2 })
    .first();
  await expect(heading).toBeAttached();

  await expectShownWhenReached(heading);
});
