import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { dialogsClosed } from './support/beans';
import {
  brewFilterSheet,
  brewList,
  brewSearch,
  shownBrews,
  startWithBrews,
} from './support/brew-list';
import { scrollToEnd } from './support/virtual-list';

/**
 * What the head of a list does, whatever it looks like: the search with the
 * terms searched last and the values it suggests, the way back to the top,
 * and the focus after each of them.
 */

function recent(page: Page): Locator {
  return page.getByRole('group', { name: 'Recent searches' });
}

function filterButton(page: Page): Locator {
  return page.getByRole('button', { name: /^Sort and filter, / });
}

test.describe('the head of a list', () => {
  test.use({ viewport: { width: 390, height: 700 } });

  test('searches, keeps the term, offers it again and suggests a value', async ({
    page,
  }) => {
    await startWithBrews(page);
    await brewSearch(page).fill('gamma');
    await expect.poll(() => shownBrews(page)).toEqual(['blend']);
    await page.keyboard.press('Enter');

    await brewSearch(page).fill('');
    await expect(recent(page).getByRole('button')).toHaveText([
      'gamma',
      'Clear history',
    ]);
    await recent(page).getByRole('button', { name: 'gamma' }).click();
    await expect(brewSearch(page)).toHaveValue('gamma');
    await expect(brewSearch(page)).toBeFocused();
    await expect.poll(() => shownBrews(page)).toEqual(['blend']);

    const suggested = page
      .getByRole('group', { name: 'Suggestions' })
      .getByRole('button');
    await expect(suggested).toHaveAccessibleName('Bean Type, Gamma Blend, 1');
    await suggested.click();
    await expect(brewSearch(page)).toHaveValue('');
    await expect(brewSearch(page)).toBeFocused();
    await expect.poll(() => shownBrews(page)).toEqual(['blend']);
  });

  test('leads back to its title and has one button to sort and filter, before and after scrolling', async ({
    page,
  }) => {
    await startWithBrews(page);
    const title = page
      .locator('brew')
      .getByRole('heading', { level: 1, name: 'Brews', exact: true });
    const toTop = page
      .locator('brew')
      .getByRole('button', { name: 'Brews. Back to top' });
    await expect(title).toBeVisible();
    await expect(toTop).toBeHidden();

    for (const scrolled of [false, true]) {
      if (scrolled) {
        await scrollToEnd(brewList(page));
        await expect(toTop).toBeVisible();
      }
      await expect(filterButton(page)).toHaveCount(1);
      await filterButton(page).click();
      await expect(brewFilterSheet(page)).toBeVisible();
      await page.keyboard.press('Escape');
      await dialogsClosed(page);
      await expect(filterButton(page)).toBeFocused();
    }

    await toTop.click();
    await expect(title).toBeFocused();
    await expect(title).toBeInViewport();
    await expect(toTop).toBeHidden();
  });
});
