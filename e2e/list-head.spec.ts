import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { dialogsClosed } from './support/beans';
import {
  brewCards,
  brewFilterSheet,
  brewList,
  brewSearch,
  shownBrews,
  startWithBrews,
} from './support/brew-list';
import { openTab } from './support/navigation';
import { seedDatabase } from './support/seed';
import { generateDataSet } from './support/synthetic-data';
import { scrollToEnd } from './support/virtual-list';

/**
 * What the head of a list does, whatever it looks like: the search with the
 * terms searched last and the values it suggests, the way back to the top,
 * and the focus after each of them.
 */

const BREWS = 'brew';
const HEADER = 'ion-header';
const BAR = `${BREWS} ${HEADER}`;
/** The title of the bar once the search has rolled away. */
const SMALL_TITLE = `${BREWS} h1.small`;

function recent(page: Page): Locator {
  return page.getByRole('group', { name: 'Recent searches' });
}

function filterButton(page: Page): Locator {
  return page.getByRole('button', { name: /^Sort and filter, / });
}

/** Enough brews that the list scrolls far. */
async function startWithManyBrews(page: Page): Promise<void> {
  await seedDatabase(
    page,
    generateDataSet({
      brews: 60,
      beans: 10,
      endDate: new Date('2026-11-01T18:00:00Z'),
    }),
  );
  await page.goto('/');
  await openTab(page, 'Brews');
  await expect(brewCards(page).first()).toBeVisible();
}

async function scrollList(page: Page, top: number): Promise<void> {
  await brewList(page).evaluate((element, to) => {
    const scroller = element
      .closest('ion-content')!
      .shadowRoot!.querySelector<HTMLElement>('.inner-scroll')!;
    scroller.scrollTop = to;
  }, top);
  await expect(page.locator(SMALL_TITLE)).toHaveCount(
    top > 0 && page.viewportSize()!.width > 320 ? 1 : 0,
  );
}

/** The first card on the screen below the bar, and where it stands. */
function shownAtTop(page: Page): Promise<{ brew: string; top: number }> {
  return page.locator(BREWS).evaluate((root) => {
    const bar = root.querySelector('ion-header')!.getBoundingClientRect();
    const card = [...root.querySelectorAll('app-brew-card')]
      .map((one) => ({
        brew: one.getAttribute('data-brew') ?? '',
        top: Math.round(one.getBoundingClientRect().top),
      }))
      .sort((one, other) => one.top - other.top)
      .find(({ top }) => top >= bar.bottom);
    return card ?? { brew: '', top: 0 };
  });
}

/** How far a card has moved; a card of the first ones that is gone is far. */
async function movedFrom(
  page: Page,
  before: { brew: string; top: number },
): Promise<number> {
  const now = await shownAtTop(page);
  return now.brew === before.brew ? Math.abs(now.top - before.top) : Infinity;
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
      .locator(BREWS)
      .getByRole('heading', { level: 1, name: 'Brews', exact: true });
    const toTop = page
      .locator(BREWS)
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

  test('opens the search from the bar once scrolled, and closes it where the list was', async ({
    page,
  }) => {
    await startWithManyBrews(page);
    await scrollList(page, 1500);
    const before = await shownAtTop(page);
    const open = page.getByRole('button', { name: 'Search brews' });

    await open.click();
    await expect(brewSearch(page)).toHaveCount(1);
    await expect(brewSearch(page)).toBeFocused();
    await expect(filterButton(page)).toHaveCount(0);
    // What was on the screen stays there while the search opens.
    await expect.poll(() => movedFrom(page, before)).toBeLessThanOrEqual(1);

    await brewSearch(page).fill('zzz');
    await expect(page.getByText('No brew matches “zzz”.')).toBeVisible();
    // So few hits bring the list back to its top; the search stays open.
    await expect(brewSearch(page)).toBeFocused();
    await expect(brewSearch(page)).toHaveValue('zzz');

    await page.getByRole('button', { name: 'Close search' }).click();
    await expect.poll(() => movedFrom(page, before)).toBeLessThanOrEqual(1);
    await expect(open).toBeFocused();
    await expect(filterButton(page)).toHaveCount(1);
  });

  test('closes it where the list was after a search at its top, too', async ({
    page,
  }) => {
    await startWithManyBrews(page);
    // The line on the page, not its copy that is read out.
    const narrowed = page
      .getByRole('paragraph')
      .filter({ hasText: /^\d+ of 60 brews/ });
    // The terms searched last push the list down until the focus leaves the search.
    await brewSearch(page).fill('kenya');
    await page.keyboard.press('Enter');
    await expect(narrowed).toBeVisible();
    await brewSearch(page).fill('');
    await expect(narrowed).toHaveCount(0);
    await expect(recent(page)).toBeVisible();
    await brewSearch(page).blur();
    await expect(recent(page)).toHaveCount(0);
    await scrollList(page, 1500);
    const before = await shownAtTop(page);

    await page.getByRole('button', { name: 'Search brews' }).click();
    await expect(brewSearch(page)).toBeFocused();
    await brewSearch(page).fill('zzz');
    await expect(page.getByText('No brew matches “zzz”.')).toBeVisible();
    await page.getByRole('button', { name: 'Close search' }).click();
    await expect.poll(() => movedFrom(page, before)).toBeLessThanOrEqual(1);
  });

  test('offers the terms searched last from the bar, too, takes a tap on one, and closes with Escape', async ({
    page,
  }) => {
    await startWithManyBrews(page);
    await brewSearch(page).fill('kenya');
    await page.keyboard.press('Enter');
    await page.goto('/');
    await openTab(page, 'Brews');
    await expect(brewCards(page).first()).toBeVisible();
    await scrollList(page, 1500);

    await page.getByRole('button', { name: 'Search brews' }).click();
    // Over the list, which would take the tap otherwise.
    await recent(page).getByRole('button', { name: 'kenya' }).click();
    await expect(brewSearch(page)).toHaveValue('kenya');
    await expect(brewSearch(page)).toBeFocused();
    // One button beside the text: that of the bar, not Ionic's below it.
    await expect(
      page.locator(BAR).getByRole('button', { name: /search$/i }),
    ).toHaveCount(1);
    await brewSearch(page).fill('');
    await expect(recent(page)).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(recent(page)).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Search brews' }),
    ).toBeFocused();
  });

  test('takes a suggestion from the bar, and keeps the focus there once its filter is gone', async ({
    page,
  }) => {
    await startWithManyBrews(page);
    await scrollList(page, 1500);
    await page.getByRole('button', { name: 'Search brews' }).click();
    await expect(brewSearch(page)).toBeFocused();
    await brewSearch(page).fill('v60');
    await page
      .getByRole('group', { name: 'Suggestions' })
      .getByRole('button')
      .first()
      .click();
    await expect(brewSearch(page)).toHaveValue('');

    const chip = page
      .locator(BREWS)
      .getByRole('button', { name: /, remove filter$/ });
    await expect(chip).toHaveCount(1);
    // What the empty field offers lies over it until the focus leaves the search.
    await chip.focus();
    await expect(recent(page)).toHaveCount(0);
    await chip.click();
    await expect(chip).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Close search' }),
    ).toBeFocused();
  });

  test('has the button to sort and filter once in the tab order and hands the focus on as it changes place', async ({
    page,
  }) => {
    await startWithManyBrews(page);
    const inBar = page.locator(BAR).getByRole('button', {
      name: /^Sort and filter, /,
    });
    await filterButton(page).focus();
    await expect(inBar).toHaveCount(0);

    await scrollList(page, 1500);
    await expect(inBar).toBeFocused();
    await expect(filterButton(page)).toHaveCount(1);

    await scrollList(page, 0);
    await expect(inBar).toHaveCount(0);
    await expect(filterButton(page)).toBeFocused();
  });

  test('keeps the head of a sheet light', async ({ page }) => {
    await startWithBrews(page);
    await filterButton(page).click();
    const title = brewFilterSheet(page).getByRole('heading', { level: 1 });
    await expect(title).toBeVisible();
    // The first ground behind the title: the head has none of its own.
    const colours = () =>
      title.evaluate((heading) => {
        let ground: Element | null = heading;
        while (
          ground &&
          getComputedStyle(ground).backgroundColor === 'rgba(0, 0, 0, 0)'
        ) {
          ground =
            ground.assignedSlot ??
            ground.parentElement ??
            (ground.getRootNode() as ShadowRoot).host;
        }
        return {
          title: getComputedStyle(heading).color,
          ground: ground && getComputedStyle(ground).backgroundColor,
        };
      });
    await expect.poll(colours).toEqual({
      title: 'rgb(33, 25, 20)',
      ground: 'rgb(255, 255, 255)',
    });
  });
});

for (const { width, height, textSize } of [
  { width: 320, height: 568, textSize: '200%' },
  { width: 844, height: 390, textSize: '100%' },
]) {
  test.describe(`the head of a list at ${width} pt and ${textSize}`, () => {
    test.use({ viewport: { width, height }, textSize });

    test('cuts neither its title nor its buttons, at the top and scrolled', async ({
      page,
    }) => {
      await startWithManyBrews(page);
      for (const top of [0, 1500]) {
        await scrollList(page, top);
        const cut = await page.locator(BAR).evaluate((header) => {
          const words = header.querySelector('h1 span')!;
          const parts = [
            ...header.querySelectorAll('h1, ion-button'),
            ...header.parentElement!.querySelectorAll(
              '.search-row ion-button, .search-row input',
            ),
          ].map((part) => part.getBoundingClientRect());
          return {
            title: words.scrollWidth > words.clientWidth,
            sides: parts.some(
              ({ left, right }) => left < 0 || right > window.innerWidth,
            ),
          };
        });
        expect(cut).toEqual({ title: false, sides: false });
      }
    });
  });
}
