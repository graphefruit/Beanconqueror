import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { dialogsClosed } from './support/beans';
import { chooseInBrewSelect, tapAddBrew } from './support/brew-form';
import {
  BREW_MILLS,
  brewCard,
  brewCardHead,
  brewCardHeart,
  brewCardOf,
  brewCards,
  brewList,
  brewRow,
  BREWS,
  brewSearch,
  brewSorts,
  brewUuidOf,
  createBrewListDataSet,
  openBrewCard,
  openBrewMenu,
  sheetWithHeading,
  shownBrews,
  startWithBrews,
  storedBrew,
  type BrewName,
} from './support/brew-list';
import { cardSubline } from './support/list-cards';
import { currentMainNavItem, openTab } from './support/navigation';
import { seedDatabase } from './support/seed';
import { readStoredValue } from './support/stored-values';
import { generateDataSet } from './support/synthetic-data';
import { toast, toastRunsOut } from './support/toast';
import { isUncovered, scrollToEnd, tallScreen } from './support/virtual-list';

/**
 * The brew list: the current brews newest first, the archive as
 * its last row, one card open at a time with its actions at its end, a
 * heart of its own on every card, the sheet "More actions" of "…" and of a
 * long press, and the search that suggests values as filters.
 */

// Tall enough that the list renders all brews of the data set.
test.use({ viewport: { width: 390, height: 2000 } });

const CURRENT: BrewName[] = [
  'favourite',
  'best',
  'blend',
  'sameTimeSecond',
  'sameTimeFirst',
];
const ARCHIVED: BrewName[] = [
  'archivedBean',
  'archivedMill',
  'archivedPreparation',
];

/** The chip of a filter value under the search, which removes it. */
function filterChip(page: Page, value: string): Locator {
  return page
    .getByRole('group', { name: 'Limits' })
    .getByRole('button', { name: `${value}, remove filter`, exact: true });
}

/** The count under the chips: "3 of 8 brews". */
function listStatus(page: Page, text: string): Locator {
  // A paragraph: the live region says the same words.
  return page
    .getByRole('paragraph')
    .filter({ hasText: new RegExp(`^${text}$`) });
}

function archiveRow(page: Page): Locator {
  return page.getByRole('button', { name: /^Archive, \d+ brews?$/ });
}

test('the current brews come newest first, the archive row adds the archived ones under their head', async ({
  page,
}) => {
  await startWithBrews(page);
  // All its brews at once: a list renders only those near the screen.
  await tallScreen(page);
  await expect.poll(() => shownBrews(page)).toEqual(CURRENT);
  await expect(page.getByRole('group', { name: 'Limits' })).toHaveCount(0);

  await archiveRow(page).click();
  await expect.poll(() => shownBrews(page)).toEqual([...CURRENT, ...ARCHIVED]);
  await expect(
    page.getByRole('heading', { name: `Open, ${CURRENT.length} brews` }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Archived, 3 brews' }),
  ).toBeVisible();
  await expect(filterChip(page, 'Open')).toBeVisible();
  await expect(filterChip(page, 'Archived')).toBeVisible();
  await expect(listStatus(page, '8 of 8 brews')).toBeVisible();
  // An archived brew keeps its menu, without the fast repeat.
  await openBrewMenu(page, 'archivedBean');
  await expect(
    page.getByRole('menuitem', { name: 'Repeat', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('menuitem', { name: 'Fast brew repeat', exact: true }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await dialogsClosed(page);

  // The × of the chip leaves the archive; with no chip left the focus goes
  // to "Sort and filter".
  await filterChip(page, 'Archived').click();
  await expect.poll(() => shownBrews(page)).toEqual(CURRENT);
  await expect(
    page.getByRole('button', { name: /^Sort and filter, / }),
  ).toBeFocused();
});

test('without the archive setting only the current brews are listed', async ({
  page,
}) => {
  await startWithBrews(
    page,
    createBrewListDataSet({ show_archived_brews: false }),
  );
  await expect.poll(() => shownBrews(page)).toEqual(CURRENT);
  await expect(archiveRow(page)).toHaveCount(0);
});

test('stored grinders of the same uuid and an archive mark that is no yes or no', async ({
  page,
}) => {
  const data = createBrewListDataSet();
  // All its brews at once: a list renders only those near the screen.
  await tallScreen(page);
  const electric = data.MILL.find((mill) => mill.name === BREW_MILLS.electric)!;
  const [template] = data.BREWS;
  const odd = 'brew-0000-4000-8000-list00000009';
  // One brew more than the screen above has room for.
  await page.setViewportSize({ width: 390, height: 4000 });
  await startWithBrews(page, {
    ...data,
    MILL: [
      ...data.MILL,
      // A later, archived copy of a current grinder: the first one counts.
      { ...electric, finished: true },
      // As an import may leave it.
      {
        ...electric,
        name: 'Imported grinder',
        finished: null,
        config: { ...electric.config, uuid: 'mill-imported' },
      },
    ],
    BREWS: [
      ...data.BREWS,
      {
        ...template,
        mill: 'mill-imported',
        config: { ...template.config, uuid: odd },
      },
    ],
  });
  // The imported grinder is current, as in the list of the grinders, and so is
  // its brew, made at the same second as the newest one and stored after it.
  await expect.poll(() => shownBrews(page)).toEqual([odd, ...CURRENT]);
  await archiveRow(page).click();
  await expect
    .poll(() => shownBrews(page))
    .toEqual([odd, ...CURRENT, ...ARCHIVED]);
  await expect(filterChip(page, 'Archived')).toBeVisible();
  await expect(listStatus(page, '9 of 9 brews')).toBeVisible();
});

test('brews and beans in the forms older versions stored them', async ({
  page,
}) => {
  const data = createBrewListDataSet();
  await startWithBrews(page, {
    ...data,
    // Long used installations keep the grind size as a number, empty texts as null.
    BREWS: data.BREWS.map((brew, index) => ({
      ...brew,
      grind_size: index % 2 === 0 ? 37.5 : null,
      note: null,
    })),
    BEANS: data.BEANS.map((bean, index) => ({
      ...bean,
      note: null,
      aromatics: null,
      url: null,
      ean_article_number: null,
      cupping_points: index % 2 === 0 ? 88 : '',
    })),
  });
  await expect.poll(() => shownBrews(page)).toEqual(CURRENT);
  await expect(
    brewCard(page, 'favourite').getByText('37.5', { exact: true }),
  ).toBeVisible();
});

for (const { width, textSize } of [
  { width: 390, textSize: '100%' },
  { width: 320, textSize: '100%' },
  { width: 320, textSize: '200%' },
]) {
  test.describe(`at ${width} pt and ${textSize}`, () => {
    test.use({ viewport: { width, height: 2000 }, textSize });

    test('the heart is the first button of the opened card, away from its arrow', async ({
      page,
    }) => {
      await startWithBrews(page);
      const card = brewCard(page, 'favourite');
      // Closed, the head has no heart to hit instead of the arrow.
      await expect(brewCardHeart(card)).toHaveCount(0);
      await openBrewCard(card);
      const heart = brewCardHeart(card);
      const target = (await heart.boundingBox())!;
      const arrow = (await card.locator('.chevron').boundingBox())!;
      const edit = (await card
        .getByRole('button', { name: 'Edit', exact: true })
        .boundingBox())!;
      // Drawn 28 wide without a ring; its touch target reaches 44 both ways.
      const tap = await heart.evaluate((button) => {
        const after = getComputedStyle(button, '::after');
        return [parseFloat(after.width), parseFloat(after.height)];
      });
      expect(tap[0]).toBeGreaterThanOrEqual(44);
      expect(tap[1]).toBeGreaterThanOrEqual(44);
      expect(target.x + target.width).toBeLessThanOrEqual(edit.x);
      expect(target.y).toBeGreaterThan(arrow.y + arrow.height);
      await expect(heart).toHaveAttribute('aria-pressed', 'true');
      expect(await isUncovered(heart)).toBe(true);
    });
  });
}

test('the heart sets and takes the favourite, the card stays open', async ({
  page,
}) => {
  await startWithBrews(page);
  const card = brewCard(page, 'blend');
  await openBrewCard(card);
  await expect(brewCardHeart(card)).toHaveAttribute('aria-pressed', 'false');

  await brewCardHeart(card).click();
  await expect
    .poll(async () => (await storedBrew(page, 'blend'))?.favourite)
    .toBe(true);
  await expect(brewCardHeart(card)).toHaveAttribute('aria-pressed', 'true');
  await expect(brewCardHead(card)).toHaveAttribute('aria-expanded', 'true');
  // Said as the toast shows it.
  await expect(toast(page, 'Favourite added')).toBeVisible();

  await brewCardHeart(card).click();
  await expect
    .poll(async () => (await storedBrew(page, 'blend'))?.favourite)
    .toBe(false);
});

test('sorted by date the list heads each day with its count, the cards with their time only @date', async ({
  page,
}) => {
  await startWithBrews(page);
  const list = brewList(page);
  // The first brew was made yesterday, the next ones each a day earlier;
  // yesterday is named with its date.
  const yesterday = list.getByRole('heading', {
    level: 3,
    name: /^Yesterday ?, \d/,
  });
  await expect(yesterday).toBeVisible();
  await expect(list.getByText('1 brew', { exact: true }).first()).toBeVisible();
  // The month the list starts with is only read out, above the days.
  await expect(list.getByRole('heading', { level: 2 }).first()).toBeAttached();
  const card = brewCard(page, 'favourite');
  // The card names itself short: name, when, with what; its sub line shows
  // only the time under the head of its day.
  await expect(brewCardHead(card)).toHaveAccessibleName(
    /^Alpha Filter ?, Yesterday, \d\d:\d\d, V60, Favourite$/,
  );
  expect(await cardSubline(card)).toEqual([
    expect.stringMatching(/^\d\d:\d\d$/),
    'V60',
  ]);
  // The values follow the button as a list of terms and their values.
  await expect(
    card.getByRole('term').filter({ hasText: 'Dose and amount' }),
  ).toBeVisible();
});

test('sorted otherwise the list has no heads of days @date', async ({
  page,
}) => {
  await startWithBrews(
    page,
    createBrewListDataSet({ brew_sort: brewSorts('RATING', 'DESCENDING') }),
  );
  await expect(brewCards(page).first()).toBeVisible();
  await expect(brewList(page).getByRole('heading')).toHaveCount(0);
});

test('one card is open at a time, with Edit, Repeat and "…" at its end', async ({
  page,
}) => {
  await startWithBrews(page);
  const first = brewCard(page, 'favourite');
  const second = brewCard(page, 'best');

  await brewCardHead(first).click();
  await expect(brewCardHead(first)).toHaveAttribute('aria-expanded', 'true');
  const bar = first.getByRole('group', { name: /^Actions for / });
  await expect(bar.getByRole('button')).toHaveText(['', 'Edit', 'Repeat', '']);
  await expect(bar.getByRole('button').first()).toHaveAccessibleName(
    /^Favourite, /,
  );
  await expect(
    bar.getByRole('button', { name: /^More actions for / }),
  ).toBeVisible();

  await brewCardHead(second).click();
  await expect(brewCardHead(second)).toHaveAttribute('aria-expanded', 'true');
  await expect(brewCardHead(first)).toHaveAttribute('aria-expanded', 'false');
});

test('"…" and a long press open the sheet of the brew, named with its date', async ({
  page,
}) => {
  await startWithBrews(page);
  await openBrewMenu(page, 'blend');
  const dialog = page.getByRole('dialog', { name: 'Gamma Blend' });
  await expect(dialog).toBeVisible();
  // The line below the title shows date and time; the dialog is described by it.
  await expect(dialog).toHaveAccessibleDescription(/ · \d\d:\d\d$/);
  const sheet = sheetWithHeading(page, 'Gamma Blend');
  await expect(sheet.getByText(/^\d\d:\d\d$/)).toBeVisible();
  await expect(sheet.getByRole('menuitem')).toHaveText([
    'Details',
    'Edit',
    'Repeat',
    'Fast brew repeat',
    'Rating',
    'Best brew',
    'Cupping',
    'Share as image',
    'Delete',
  ]);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await dialogsClosed(page);

  const head = await brewCardHead(brewCard(page, 'best')).elementHandle();
  await head!.dispatchEvent('touchstart');
  await page.clock.runFor(600);
  await head!.dispatchEvent('touchend');
  await expect(
    page.getByRole('dialog', { name: 'Äthiopien Natural' }),
  ).toBeVisible();
});

test('the search suggests a bean as a filter and counts what it finds', async ({
  page,
}) => {
  await startWithBrews(page);
  await brewSearch(page).fill('gam');

  const suggestion = page
    .getByRole('group', { name: 'Suggestions' })
    .getByRole('button');
  await expect(suggestion).toHaveCount(1);
  await expect(suggestion).toHaveAccessibleName('Bean Type, Gamma Blend, 1');
  await expect(listStatus(page, '1 of 8 brews')).toBeVisible();

  await suggestion.click();
  await expect(brewSearch(page)).toHaveValue('');
  await expect.poll(() => shownBrews(page)).toEqual(['blend']);
  await expect(filterChip(page, 'Gamma Blend')).toBeVisible();
  await expect(listStatus(page, '1 of 8 brews')).toBeVisible();
});

/*
 * Many brews: the list renders only the cards near the screen.
 */

async function showManyBrews(page: Page): Promise<void> {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedDatabase(
    page,
    generateDataSet({
      brews: 40,
      beans: 10,
      archivedBeanShare: 0.5,
      endDate: new Date('2026-11-01T18:00:00Z'),
    }),
  );
  await page.goto('/');
  await openTab(page, 'Brews');
  await expect(brewCards(page).first()).toBeVisible();
}

function scrollTop(page: Page): Promise<number> {
  return brewList(page).evaluate(
    (element) =>
      element.closest('ion-content')?.shadowRoot?.querySelector('.inner-scroll')
        ?.scrollTop ?? -1,
  );
}

test('the list stays with the brew after a card action and returns to the top for a search', async ({
  page,
}) => {
  await showManyBrews(page);
  const firstUuid = await brewUuidOf(brewCards(page).first());
  await scrollToEnd(brewList(page));
  const lastUuid = (await brewUuidOf(brewCards(page).last()))!;
  const last = brewCardOf(page, lastUuid);
  await expect(last).toBeInViewport();

  await openBrewCard(last);
  await brewCardHeart(last).click();
  await expect
    .poll(async () => {
      const brews = await readStoredValue<
        { config: { uuid: string }; favourite: boolean }[]
      >(page, 'BREWS');
      return brews?.find((brew) => brew.config.uuid === lastUuid)?.favourite;
    })
    .toBe(true);

  await expect(last).toBeInViewport();
  await expect(brewCardOf(page, firstUuid)).toHaveCount(0);
  // The message lies over the keys at the foot of the list until its time is over.
  await toastRunsOut(page, 'Favourite added');
  await expect.poll(() => isUncovered(brewCardHeart(last))).toBe(true);

  await brewSearch(page).fill('e');
  await expect.poll(() => scrollTop(page)).toBe(0);
  await expect(brewCards(page).first()).toBeInViewport();
});

test('a brew added on Home is on the screen when the list is shown again', async ({
  page,
}) => {
  await showManyBrews(page);
  await scrollToEnd(brewList(page));
  const before = await readStoredValue<{ config: { uuid: string } }[]>(
    page,
    'BREWS',
  );
  const known = new Set(before?.map((brew) => brew.config.uuid));

  await openTab(page, 'Home');
  await tapAddBrew(page);
  // A new brew starts with the method used last; the V60 has an amount of water.
  await chooseInBrewSelect(page, 'Preparation', 'V60');
  await page.getByRole('textbox', { name: 'Dose (g)' }).fill('18');
  await page.getByRole('textbox', { name: /^Amount of water/ }).fill('300');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // Home stays after the save; the brew is looked for once the list is back.
  await expect(currentMainNavItem(page, 'Home')).toBeVisible();
  await openTab(page, 'Brews');

  let added: string | undefined;
  await expect
    .poll(async () => {
      const brews = await readStoredValue<{ config: { uuid: string } }[]>(
        page,
        'BREWS',
      );
      added = brews?.find((brew) => !known.has(brew.config.uuid))?.config.uuid;
      return added;
    })
    .toBeDefined();
  await expect(brewCardOf(page, added)).toBeInViewport();
});

/** The card that holds the focus, by its brew. */
function focusedCard(page: Page): Promise<string | null | undefined> {
  return page.evaluate(() =>
    document.activeElement?.closest('app-brew-card')?.getAttribute('data-brew'),
  );
}

async function deleteBrew(page: Page, uuid: string): Promise<void> {
  const card = brewCardOf(page, uuid);
  await brewCardHead(card).click();
  await card.getByRole('button', { name: /^More actions for / }).click();
  await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Yes' })
    .click();
  await expect(card).toHaveCount(0);
}

test('a deleted brew passes the focus on to the brew at its place', async ({
  page,
}) => {
  await showManyBrews(page);
  await expect.poll(() => brewCards(page).count()).toBeGreaterThan(1);
  const uuids = await brewCards(page).evaluateAll((rows) =>
    rows.map((row) =>
      row.querySelector('app-brew-card')?.getAttribute('data-brew'),
    ),
  );

  // The head of the next day may lie between the two cards.
  await deleteBrew(page, uuids[0]!);
  await expect.poll(() => focusedCard(page)).toBe(uuids[1]);
});

test('a deleted brew at the end of its day passes the focus over the head of the next day @date', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 2000 });
  const data = createBrewListDataSet();
  // "Äthiopien Natural" and "Gamma Blend" on the same day, the blend later
  // that day; the next brews a day after.
  const best = data.BREWS.find((brew) => brew.config.uuid === BREWS.best)!;
  const blend = data.BREWS.find((brew) => brew.config.uuid === BREWS.blend)!;
  blend.config = {
    ...blend.config,
    unix_timestamp: best.config.unix_timestamp - 3600,
  };
  await startWithBrews(page, data);
  const order = await shownBrews(page);
  const next = order[order.indexOf('blend') + 1] as BrewName;
  // The next brew is of another day: its row starts with the head of its day.
  await expect(
    brewRow(page, next).getByRole('heading', { level: 3 }),
  ).toHaveCount(1);

  await deleteBrew(page, BREWS.blend);
  await expect.poll(() => focusedCard(page)).toBe(BREWS[next]);
});
