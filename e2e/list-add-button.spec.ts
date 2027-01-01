import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { answerDeleteQuestion } from './support/beans';
import {
  createMillDataSet,
  millAction,
  millField,
  millNames,
  startWithMills,
} from './support/mills';
import { openFromProfile } from './support/profile';
import { seedDatabase } from './support/seed';
import { generateDataSet } from './support/synthetic-data';
import { mainTabName } from './support/texts';
import { isUncovered, scrollToEnd, VIRTUAL_LIST } from './support/virtual-list';

/**
 * Every list adds its entries from a floating button at the bottom right, as
 * the Brews tab does (brew-add-button.spec.ts). Its names in English and
 * German and the import of beans in the header are checked in
 * src/app/__tests__/list-buttons.spec.ts.
 */

interface List {
  name: string;
  open: (page: Page) => Promise<void>;
  add: string;
  card: string;
  /** The button of a card that opens its actions. */
  options: RegExp;
  /** The button that collapses the cards, if the list has one. */
  collapse?: string;
  /** Opens a card whose options show only then. */
  expand?: (card: Locator) => Promise<void>;
  /** A field of the form the button opens. */
  opens: (page: Page) => Locator;
  /** The search of the list, while it is used the button gives way. */
  search?: string;
}

const LISTS: List[] = [
  {
    name: 'beans',
    open: async (page) => {
      await page.getByRole('tab', { name: mainTabName('Beans') }).click();
      await expect(page).toHaveURL(/\/home\/beans$/);
    },
    add: 'Add bean',
    card: 'beans app-bean-card',
    options: /^More actions for /,
    expand: (card) =>
      card.getByRole('button', { expanded: false }).first().click(),
    opens: (page) => page.getByRole('textbox', { name: /^Name/ }),
    search: 'Search beans',
  },
  {
    name: 'grinders',
    open: (page) => openFromProfile(page, 'Grinders'),
    add: 'Add grinder',
    card: 'mill app-mill-card',
    options: /^More actions for /,
    // The opened card scrolls its bar clear of the add button (H8).
    expand: (card) =>
      card.getByRole('button', { expanded: false }).first().click(),
    opens: (page) => page.getByRole('textbox', { name: /^Name/ }),
    search: 'Search grinders',
  },
  {
    name: 'preparation methods',
    open: (page) => openFromProfile(page, 'Preparations'),
    add: 'Add preparation',
    card: 'preparation app-preparation-card',
    options: /^More actions for /,
    expand: (card) =>
      card.getByRole('button', { expanded: false }).first().click(),
    opens: (page) =>
      page.locator('ion-modal').getByText('V60', { exact: true }),
    search: 'Search preparations',
  },
  {
    name: 'water',
    open: (page) => openFromProfile(page, 'Water'),
    add: 'Add water',
    card: 'app-water app-water-card',
    options: /^More actions for /,
    expand: (card) =>
      card.getByRole('button', { expanded: false }).first().click(),
    opens: (page) => page.getByRole('button', { name: /^Pure Coffee Water,/ }),
    search: 'Search waters',
  },
];

async function startWithData(page: Page): Promise<void> {
  const data = generateDataSet({
    brews: 30,
    // Enough available beans that the collapsed list scrolls, too.
    beans: 60,
    endDate: new Date('2026-11-01T18:00:00Z'),
  });
  data.SETTINGS[0].show_water_section = true;
  await seedDatabase(page, data);
  await page.goto('/');
}

function tabBar(page: Page) {
  return page.getByRole('tablist').filter({
    has: page.getByRole('tab', { name: 'Home', exact: true }),
  });
}

/** The list renders only the cards in view. */
function listOf(page: Page, list: List): Locator {
  return page.locator(list.card.split(' ')[0]).locator(VIRTUAL_LIST).first();
}

function addButton(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true }).filter({
    visible: true,
  });
}

for (const list of LISTS) {
  test(`${list.name}: the add button floats 16 from the bottom right`, async ({
    page,
  }) => {
    await startWithData(page);
    await list.open(page);

    await expect(addButton(page, list.add)).toHaveCount(1);
    const viewport = page.viewportSize()!;
    // Measured again until the page has finished sliding in.
    await expect(async () => {
      const button = (await addButton(page, list.add).boundingBox())!;
      const bar = (await tabBar(page).boundingBox())!;
      expect(button.width).toBeGreaterThanOrEqual(44);
      expect(button.height).toBeGreaterThanOrEqual(44);
      // 16 from the end edge and above the tab bar, as on every list.
      expect(bar.y - (button.y + button.height)).toBeCloseTo(16, 0);
      expect(viewport.width - (button.x + button.width)).toBeCloseTo(16, 0);
    }).toPass();

    await addButton(page, list.add).click();
    await expect(list.opens(page)).toBeVisible();
  });

  test(`${list.name}: the last entry scrolls clear of the add button`, async ({
    page,
  }) => {
    await startWithData(page);
    await list.open(page);
    const cards = page.locator(list.card);
    await expect(cards.first()).toBeVisible();
    // Where the button stands: a button that gives way while scrolling down
    // comes back there as soon as the list scrolls up.
    let place = { y: 0 };
    await expect(async () => {
      const before = (await addButton(page, list.add).boundingBox())!;
      const after = (await addButton(page, list.add).boundingBox())!;
      expect(after.y).toBe(before.y);
      place = after;
    }).toPass();

    await scrollToEnd(listOf(page, list));
    await expect(async () => {
      const last = (await cards.last().boundingBox())!;
      expect(last.y + last.height).toBeLessThanOrEqual(place.y);
    }).toPass();
  });

  // Collapsed cards are short, so their options sit closest to the bottom.
  test(`${list.name}: the options of the last entry can be tapped past the add button`, async ({
    page,
  }) => {
    await startWithData(page);
    await list.open(page);
    const cards = page.locator(list.card);
    await expect(cards.first()).toBeVisible();
    if (list.collapse) {
      await page
        .getByRole('button', { name: list.collapse })
        .filter({ visible: true })
        .click();
    }

    const options = cards
      .last()
      .getByRole('button', { name: list.options, exact: true });
    await scrollToEnd(listOf(page, list));
    await list.expand?.(cards.last());
    await expect(options).toBeInViewport();
    await expect.poll(() => isUncovered(options)).toBe(true);
  });
}

for (const list of LISTS.filter((one) => one.search)) {
  test(`${list.name}: the add button gives way while the search is used`, async ({
    page,
  }) => {
    await startWithData(page);
    await list.open(page);
    // An inert button has no role, so the host is found by its label.
    // eslint-disable-next-line playwright/no-raw-locators -- "away" is a state of the host, not of its role
    const host = page.locator('app-add-button').filter({
      has: page.locator(`button[aria-label="${list.add}"]`),
    });
    await expect(host).not.toHaveClass(/\baway\b/);

    const search = page.getByRole('searchbox', { name: list.search });
    await search.fill('a');
    await expect(host).toHaveClass(/\baway\b/);
    // Hidden, it is out of reach of Tab and screen readers.
    await expect(host).toHaveAttribute('inert', '');

    // Emptied without a keyboard open, it is back though the field keeps
    // the focus.
    await search.fill('');
    await expect(search).toBeFocused();
    await expect(host).not.toHaveClass(/\baway\b/);
    await expect(host).not.toHaveAttribute('inert');
  });
}

test('an empty list has one way to add, and the floating button once there is an entry', async ({
  page,
}) => {
  await startWithMills(page, { ...createMillDataSet(), MILL: [], BREWS: [] });
  const add = addButton(page, 'Add grinder');
  // eslint-disable-next-line playwright/no-raw-locators -- which of the two it is, its role does not say
  const floating = page.locator('mill app-add-button');

  await expect(add).toHaveCount(1);
  await expect(floating).toHaveAttribute('inert', '');
  await add.click();
  await millField(page, 'Name').fill('Comandante');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => millNames(page)).toEqual(['Comandante']);
  await expect(floating).not.toHaveAttribute('inert');
  await expect(add).toHaveCount(1);

  await millAction(page, 'Comandante', 'Delete');
  await answerDeleteQuestion(page, 'Comandante', 'Yes');
  await expect.poll(() => millNames(page)).toEqual([]);
  await expect(add).toHaveCount(1);
  await expect(floating).toHaveAttribute('inert', '');
  await expect(add).toBeFocused();
});
