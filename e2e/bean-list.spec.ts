import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { BEANS, createBeanDataSet, ROASTER_NORTH } from './support/bean-data';
import {
  BEAN_TEST_NOW,
  beanAction,
  beanCard,
  beanCardHead,
  beanCards,
  beanCardSigns,
  beanFilterButton,
  beanNames,
  beanRestShare,
  dialogsClosed,
  longPress,
  openBeanFilter,
  openBeansTab,
  searchBeans,
  showBeanSegment,
  startWithBeans,
  storedBeanFilters,
  storedBeansNamed,
} from './support/beans';
import { sheetEntryNames } from './support/list-cards';
import { createRoastingDataSet } from './support/roasting';
import { seedDatabase } from './support/seed';
import { isUncovered, scrollToEnd, VIRTUAL_LIST } from './support/virtual-list';

/**
 * The bean list: the beans in stock by name, frozen and
 * archived beans by the boxes under "Show" and favourites under "Filter" in
 * the sheet "Sort and filter", each state under its head while several
 * show, one line while filters are set, a search over all states, and
 * the card with its bar, its actions at the end and the sheet "More
 * actions". The list only renders the cards near the screen.
 */

/** The heads over the cards of each state, while several show. */
function stateHeads(page: Page) {
  return page.getByRole('heading', {
    level: 2,
    name: /^(In stock|Frozen|Archived), \d+ beans?$/,
  });
}

const STOCK = [
  BEANS.alpha,
  BEANS.ethiopia,
  BEANS.overused,
  BEANS.small,
  BEANS.blend,
  BEANS.thawed,
  BEANS.portionSource,
];

/** Ionic slots the content of a sheet into its dialog: the page is its scope. */
function sheet(page: Page) {
  return page;
}

test('the list shows the beans in stock by name, compact with the age and the rest of the bag', async ({
  page,
}) => {
  await startWithBeans(page);

  // Without a sort order the names are compared as the language does: "Ä"
  // follows "A".
  await expect
    .poll(async () => (await beanNames(page)).slice(0, 4))
    .toEqual(STOCK.slice(0, 4));
  // 213.5 g of 250 g left; the button is named short, the rest said.
  const alpha = beanCard(page, BEANS.alpha);
  await expect(beanCardHead(page, BEANS.alpha)).toHaveAccessibleName(
    // Chrome puts a space after the last word of the name.
    new RegExp(
      `^${BEANS.alpha} ?, Remaining 213\\.5 of 250 grams, 10 days old, Favourite$`,
    ),
  );
  await expect(alpha).toContainText('213.5 g');
  // More used than the bag held: empty.
  await expect(beanCardHead(page, BEANS.overused)).toHaveAccessibleName(
    /, Remaining 0 of 100 grams, empty, 20 days old$/,
  );
  // What was not recorded, such as a weight, is left out.
  await expect(beanCardHead(page, BEANS.ethiopia)).not.toHaveAccessibleName(
    /not recorded/,
  );
  // The heart can be tapped on the closed card.
  await expect(
    alpha.getByRole('button', { name: `Favourite, ${BEANS.alpha}` }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('tab', { name: /^Available/ })).toHaveCount(0);
});

test('a heart tapped under "Only favourites" takes the focus along when its card leaves the list', async ({
  page,
}) => {
  await startWithBeans(page);
  await openBeanFilter(page);
  await sheet(page)
    .getByRole('checkbox', { name: /^Only favourites,/ })
    .click();
  await sheet(page)
    .getByRole('button', { name: /^Show / })
    .click();
  await dialogsClosed(page);
  await expect.poll(() => beanNames(page)).toEqual([BEANS.alpha]);

  await beanCardHead(page, BEANS.alpha).click();
  const heart = beanCard(page, BEANS.alpha).getByRole('button', {
    name: `Favourite, ${BEANS.alpha}`,
  });
  await heart.click();

  await expect(beanCards(page)).toHaveCount(0);
  // The only favourite is gone: the focus goes to "Sort and filter".
  await expect(beanFilterButton(page)).toBeFocused();
});

test('the boxes under "Show" add frozen and archived beans, each state under its head; a chip for each, and "Reset all"', async ({
  page,
}) => {
  await startWithBeans(page);
  await openBeanFilter(page);
  const show = sheet(page).getByRole('group', { name: 'Show' });
  // The last state ticked cannot be unticked, and says so.
  const boxes = [
    `In stock, ${STOCK.length}. At least one stays ticked.`,
    // Counted as the head over the cards counts: a bag as one.
    'Frozen, 2',
    'Archived, 3',
  ];
  await expect(show.getByRole('checkbox')).toHaveCount(boxes.length);
  for (const [index, name] of boxes.entries()) {
    await expect(show.getByRole('checkbox').nth(index)).toHaveAccessibleName(
      name,
    );
  }
  await expect(show.getByRole('checkbox').first()).toBeChecked();
  await expect(show.getByRole('checkbox').first()).toBeDisabled();
  // Favourites narrow what shows, in a group of their own.
  await expect(
    sheet(page)
      .getByRole('group', { name: 'Filter' })
      .getByRole('checkbox', { name: 'Only favourites, 1' }),
  ).toBeVisible();
  await sheet(page).getByRole('button', { name: 'Close' }).click();
  await dialogsClosed(page);

  await showBeanSegment(page, 'Frozen');
  // The three portions of one bag share a card; one state has no head.
  await expect(beanCards(page)).toHaveCount(2);
  await expect(stateHeads(page)).toHaveCount(0);
  const chips = page.getByRole('group', { name: 'Limits' }).getByRole('button');
  await expect(chips).toHaveText(['Frozen']);
  await expect(chips).toHaveAccessibleName('Frozen, remove filter');
  await expect(
    page.getByRole('paragraph').filter({ hasText: /^\d+ of \d+ beans$/ }),
  ).toBeVisible();
  await expect(beanFilterButton(page)).toHaveAccessibleName(/, 1 filter set$/);

  await showBeanSegment(page, 'Archive');
  await expect
    .poll(() => beanNames(page))
    .toEqual([BEANS.archived, BEANS.archivedFrozen, BEANS.archivedLate]);
  await expect(beanCardHead(page, BEANS.archived)).toHaveAccessibleName(
    /, Archived$/,
  );

  // Frozen and archived together, each under its head; from two chips on
  // "Reset filters" stands beside the count, and the message brings them back.
  await (
    await openBeanFilter(page)
  )
    .getByRole('checkbox', { name: /^Frozen,/ })
    .click();
  await sheet(page)
    .getByRole('button', { name: /^Show / })
    .click();
  await dialogsClosed(page);
  await expect(chips).toHaveText(['Frozen', 'Archived']);
  await expect(stateHeads(page)).toHaveText(['Frozen 2', 'Archived 3']);
  await expect(stateHeads(page).first()).toHaveAccessibleName(
    'Frozen, 2 beans',
  );
  // The head names the state: no "Archived" beside the name, still said.
  await expect(
    beanCard(page, BEANS.archived).getByText('Archived', { exact: true }),
  ).toHaveCount(0);
  await expect(beanCardHead(page, BEANS.archived)).toHaveAccessibleName(
    /, Archived$/,
  );
  await page
    .getByRole('button', { name: 'Reset filters', exact: true })
    .click();
  await expect
    .poll(async () => (await beanNames(page)).slice(0, 2))
    .toEqual(STOCK.slice(0, 2));
  await expect(page.getByRole('group', { name: 'Limits' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(chips).toHaveText(['Frozen', 'Archived']);
});

test('roast type Filter with only the beans in stock shows no frozen bean, but a thawed one, named thawed', async ({
  page,
}) => {
  // Every bean of the test data is a filter roast, the frozen ones too.
  await startWithBeans(page);
  await openBeanFilter(page);
  await sheet(page)
    .getByRole('button', { name: 'Filter', exact: true })
    .click();
  await expect(
    sheet(page).getByRole('checkbox', { name: /^In stock,/ }),
  ).toBeChecked();
  await expect(
    sheet(page).getByRole('checkbox', { name: /^Frozen,/ }),
  ).not.toBeChecked();
  await sheet(page)
    .getByRole('button', { name: `Show ${STOCK.length} beans` })
    .click();
  await dialogsClosed(page);

  // The sheet counted the beans in stock alone ("Show 7 beans"); the list
  // renders the cards near the screen only.
  await expect
    .poll(async () => (await beanNames(page)).slice(0, 6))
    .toEqual(STOCK.slice(0, 6));
  // The thawed bag is in stock again; it keeps its frozen id and says so, with the
  // sign of a thawed one.
  await expect(beanCardHead(page, BEANS.thawed)).toHaveAccessibleName(
    new RegExp(`^${BEANS.thawed} ?, Thawed, TA1,`),
  );
  await expect
    .poll(() => beanCardSigns(beanCard(page, BEANS.thawed)))
    .toEqual(['beanconqueror-iconoven-thaw']);
});

test('a frozen bean is marked by a snowflake and keeps its bar; a bag of portions has a piece for each', async ({
  page,
}) => {
  await startWithBeans(page);
  await showBeanSegment(page, 'Frozen');

  const frost = beanCard(page, BEANS.frozen);
  await expect
    .poll(() => beanCardSigns(frost))
    .toEqual(['beanconqueror-nodo-snowflake']);
  expect(await beanRestShare(frost)).toBe(1);
  // Said once, with the line below the name: frozen with its id.
  await expect(beanCardHead(page, BEANS.frozen)).toHaveAccessibleName(
    new RegExp(`^${BEANS.frozen} ?, Frozen, EF1, Remaining 250 of 250 grams$`),
  );
  // Compact has no room for the pieces of a bag: it says what is left of all.
  const bag = beanCard(page, BEANS.portion);
  expect(await beanRestShare(bag)).toBeNull();
  await expect(bag).toContainText('240 g');
});

test('"Only self-roasted" keeps the beans roasted from own green beans, each with a flame', async ({
  page,
}) => {
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, createRoastingDataSet());
  await page.goto('/');
  await openBeansTab(page);

  const alpha = beanCard(page, BEANS.alpha);
  await expect
    .poll(() => beanCardSigns(alpha))
    .toEqual(['beanconqueror-nodo-flame']);
  // 213.5 g of 250 g.
  expect(await beanRestShare(alpha)).toBeCloseTo(0.854, 3);
  expect(await beanCardSigns(beanCard(page, BEANS.ethiopia))).toEqual([]);
  await openBeanFilter(page);
  await sheet(page)
    .getByRole('checkbox', { name: 'Only self-roasted, 3' })
    .click();
  await sheet(page).getByRole('button', { name: 'Show 3 beans' }).click();
  await dialogsClosed(page);

  await expect
    .poll(() => beanNames(page))
    .toEqual([BEANS.alpha, BEANS.blend, BEANS.portionSource]);
  const chips = page.getByRole('group', { name: 'Limits' }).getByRole('button');
  await expect(chips).toHaveText(['Self-roasted']);
  await expect
    .poll(async () => (await storedBeanFilters(page))?.OPEN)
    .toMatchObject({ self_roasted: true });
  await chips.first().click();
  await expect
    .poll(async () => (await beanNames(page)).length)
    .toBe(STOCK.length);
});

test('a search finds over all states and names the state of each card', async ({
  page,
}) => {
  await startWithBeans(page);

  // A comma means "or"; the frozen id is searched as well.
  await searchBeans(page, 'iota, ef1');
  await expect
    .poll(() => beanNames(page))
    .toEqual([BEANS.frozen, BEANS.archived]);
  // Compact names a bean frozen on its own by its id instead of its age.
  await expect(beanCardHead(page, BEANS.frozen)).toHaveAccessibleName(
    new RegExp(`^${BEANS.frozen} ?, Frozen, EF1, `),
  );
  // The states found go apart, each under its head.
  await expect(stateHeads(page)).toHaveText(['Frozen 1', 'Archived 1']);
  await expect(
    page.getByRole('paragraph').filter({ hasText: /^2 of \d+ beans$/ }),
  ).toBeVisible();

  await searchBeans(page, 'nothing like it');
  await expect(beanCards(page)).toHaveCount(0);
  await expect(page.getByText('No hits for “nothing like it”.')).toBeVisible();
  await page.getByRole('button', { name: 'Reset search' }).click();
  await expect(page.getByRole('searchbox')).toHaveValue('');
  await expect(beanCard(page, BEANS.alpha)).toBeVisible();
});

test('without a bean in stock the list leads to the archive, and its first bean brings the "+" back', async ({
  page,
}) => {
  const data = createBeanDataSet({ now: BEAN_TEST_NOW });
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, {
    ...data,
    BEANS: data.BEANS.filter((bean) => bean.finished),
  });
  await page.goto('/');
  await openBeansTab(page);

  await expect(
    page.getByRole('heading', { name: "You're out of fresh beans!" }),
  ).toBeVisible();
  await expect(page.getByText('3 beans are in the archive.')).toBeVisible();

  await page.getByRole('button', { name: 'Show archive' }).click();
  await expect
    .poll(() => beanNames(page))
    .toEqual([BEANS.archived, BEANS.archivedFrozen, BEANS.archivedLate]);
  await expect(beanCardHead(page, BEANS.archived)).toBeFocused();
  // The "+" takes the place of the button of the empty list.
  await expect(
    page.getByRole('button', { name: 'Add bean' }).filter({ visible: true }),
  ).toHaveCount(1);

  await page.getByRole('button', { name: 'Archived, remove filter' }).click();
  await expect(
    page.getByRole('button', { name: 'Show archive' }),
  ).toBeVisible();
});

test('the sheet sorts and filters by roaster and stores both for the beans in stock', async ({
  page,
}) => {
  await startWithBeans(page);
  await openBeanFilter(page);
  await sheet(page).getByRole('radio', { name: 'Bean name' }).click();
  await sheet(page).getByRole('radio', { name: 'Descending' }).click();
  await sheet(page).getByRole('button', { name: ROASTER_NORTH }).click();
  await sheet(page)
    .getByRole('button', { name: /^Show 1 bean$/ })
    .click();
  await dialogsClosed(page);

  await expect.poll(() => beanNames(page)).toEqual([BEANS.alpha]);
  await expect
    .poll(async () => (await storedBeanFilters(page))?.OPEN)
    .toMatchObject({ bean_roaster: [ROASTER_NORTH] });
});

test('the sheet narrows by roast, rating and an unknown type, said with their values, and each chip takes its own back', async ({
  page,
}) => {
  const data = createBeanDataSet({ now: BEAN_TEST_NOW });
  Object.assign(
    data.BEANS.find(({ name }) => name === BEANS.blend)!,
    {
      // Roasted today, and of no type, as older versions stored it.
      roastingDate: BEAN_TEST_NOW.toISOString(),
      roast_range: 4,
      bean_roasting_type: '',
    },
  );
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, data);
  await page.goto('/');
  await openBeansTab(page);
  await openBeanFilter(page);
  const stepUp = async (name: string, steps: number, value: string) => {
    const knob = sheet(page).getByRole('slider', { name });
    await knob.focus();
    for (let step = 0; step < steps; step++) {
      await page.keyboard.press('ArrowRight');
    }
    await expect(knob).toHaveAttribute('aria-valuetext', value);
  };

  const unknown = sheet(page).getByRole('button', {
    name: 'Unknown',
    exact: true,
  });
  await unknown.click();
  await expect(unknown).toHaveAttribute('aria-pressed', 'true');
  await stepUp('Rating, from', 3, '3');
  await sheet(page).getByRole('button', { name: 'Roast, All' }).click();
  await expect(page.getByRole('dialog', { name: 'Roast' })).toBeVisible();
  await stepUp('Degree of roast, from', 3, '1.5');
  for (const name of ['Roast date from', 'Roast date to']) {
    await page
      .getByRole('group', { name })
      .getByRole('button', { name: 'Today' })
      .click();
  }
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(
    sheet(page).getByRole('button', {
      name: /^Roast, Roast 1\.5–5, Roasted from [\d.]+, Roasted until [\d.]+$/,
    }),
  ).toBeFocused();
  await sheet(page).getByRole('button', { name: 'Show 1 bean' }).click();
  await dialogsClosed(page);

  await expect.poll(() => beanNames(page)).toEqual([BEANS.blend]);
  const chips = page.getByRole('group', { name: 'Limits' }).getByRole('button');
  await expect(chips).toHaveText([
    'Unknown',
    'Rating from 3',
    'Roast 1.5–5',
    /^Roasted from /,
    /^Roasted until /,
  ]);
  await expect
    .poll(async () => (await storedBeanFilters(page))?.OPEN)
    .toMatchObject({
      bean_roasting_type: ['UNKNOWN'],
      rating: { lower: 3, upper: 5 },
      roast_range: { lower: 1.5, upper: 5 },
    });
  for (let left = 4; left >= 0; left--) {
    await chips.first().click();
    await expect(chips).toHaveCount(left);
  }
  await expect
    .poll(async () => (await beanNames(page)).length)
    .toBeGreaterThan(1);
});

test('the sheet opens 90 % high without Ionic laying the page out to measure it', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const measure = Element.prototype.getBoundingClientRect;
    const win = window as unknown as { wrapperMeasured: number };
    win.wrapperMeasured = 0;
    Element.prototype.getBoundingClientRect = function (this: Element) {
      if (this.classList.contains('modal-wrapper')) {
        win.wrapperMeasured++;
      }
      return measure.call(this);
    };
  });
  await startWithBeans(page);
  await openBeanFilter(page);

  const heights = await page.getByRole('dialog').evaluate((dialog: Element) => {
    const modal =
      dialog.closest('ion-modal') ??
      ((dialog.getRootNode() as ShadowRoot).host as HTMLElement);
    const wrapper = modal.shadowRoot?.querySelector('.modal-wrapper');
    return { modal: modal.clientHeight, sheet: wrapper?.clientHeight ?? 0 };
  });
  expect(Math.abs(heights.sheet - heights.modal * 0.9)).toBeLessThan(1);
  expect(
    await page.evaluate(
      () => (window as unknown as { wrapperMeasured: number }).wrapperMeasured,
    ),
  ).toBe(0);
});

test('many roasters are one row whose page finds and ticks them; the focus comes back to the row', async ({
  page,
}) => {
  await startWithBeans(page, { extraBeans: 110, extraRoasters: true });
  await openBeanFilter(page);
  await expect(
    sheet(page).getByRole('button', { name: ROASTER_NORTH }),
  ).toHaveCount(0);
  await sheet(page).getByRole('button', { name: 'Roaster, all 112' }).click();

  await expect(
    sheet(page).getByRole('heading', { level: 1, name: 'Roaster' }),
  ).toBeVisible();
  const back = sheet(page).getByRole('button', {
    name: 'Back to Sort and filter',
  });
  await expect(back).toBeFocused();
  await sheet(page)
    .getByRole('searchbox', { name: 'Search values' })
    .fill('roaster 105');
  await expect(sheet(page).getByRole('checkbox')).toHaveCount(1);
  await sheet(page).getByRole('checkbox', { name: 'Roaster 105, 1' }).click();

  await back.click();
  await expect(
    sheet(page).getByRole('button', { name: 'Roaster, Roaster 105' }),
  ).toBeFocused();
  await sheet(page)
    .getByRole('button', { name: /^Show 1 bean$/ })
    .click();
  await dialogsClosed(page);
  await expect.poll(() => beanNames(page)).toEqual(['Extra 105']);
});

test('an opened card ends with all details, buying again, Brew, Edit and "…"; a long press opens the same sheet', async ({
  page,
}) => {
  await startWithBeans(page);
  const alpha = beanCard(page, BEANS.alpha);
  await beanCardHead(page, BEANS.alpha).click();

  await expect(beanCardHead(page, BEANS.alpha)).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  const bar = alpha
    .getByRole('group', { name: `Actions for ${BEANS.alpha}` })
    .getByRole('button');
  const names = [
    'All details',
    'Buy again',
    'Brew',
    'Edit',
    `More actions for ${BEANS.alpha}`,
  ];
  await expect(bar).toHaveCount(names.length);
  for (const [index, name] of names.entries()) {
    await expect(bar.nth(index)).toHaveAccessibleName(name);
  }
  const more = alpha.getByRole('button', {
    name: `More actions for ${BEANS.alpha}`,
  });
  await more.click();
  const dialog = page.getByRole('dialog', { name: BEANS.alpha });
  await expect(dialog).toBeVisible();
  // Named with its roast day; details and editing first, then the main
  // action and the rest by use, archiving and deleting last. The heart
  // keeps the favourite, "Share …" the ways to share.
  await expect(dialog).toHaveAccessibleDescription(/^Roasted on \d/);
  expect(await sheetEntryNames(page)).toEqual([
    'All details',
    'Edit',
    'Brew',
    'Repeat last brew',
    'Freeze',
    'Buy again',
    'Brews of this bean, 2',
    'Cupping',
    'Combine with another bag',
    'Share …',
    'Archive',
    'Delete',
  ]);
  await page.keyboard.press('Escape');
  await dialogsClosed(page);
  await expect(more).toBeFocused();

  await longPress(page, beanCard(page, BEANS.small));
  await expect(page.getByRole('dialog', { name: BEANS.small })).toBeVisible();
});

test('the sheet of a bean shows Delete without scrolling at 390 and shares from a choice of its own', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await startWithBeans(page);
  await beanCardHead(page, BEANS.alpha).click();
  const more = beanCard(page, BEANS.alpha).getByRole('button', {
    name: `More actions for ${BEANS.alpha}`,
  });
  await more.click();
  await expect(
    page.getByRole('menuitem', { name: 'Delete', exact: true }),
  ).toBeInViewport({ ratio: 1 });

  await page.getByRole('menuitem', { name: 'Share …', exact: true }).click();
  const choice = page.getByRole('dialog', { name: 'Share' });
  await expect(choice).toBeVisible();
  await expect(choice).toHaveAccessibleDescription(BEANS.alpha);
  expect(await sheetEntryNames(page)).toEqual([
    'Share as link',
    'Share as image',
    'QR code and NFC',
  ]);
  await page.keyboard.press('Escape');
  await dialogsClosed(page);
  await expect(more).toBeFocused();
});

test('the card of a frozen bag lists its portions, each with its own sheet', async ({
  page,
}) => {
  await startWithBeans(page);
  await showBeanSegment(page, 'Frozen');

  // The entry in the sheet of one portion sets the heart of its whole bag.
  await beanAction(page, BEANS.portion, 'Favourite');
  await dialogsClosed(page);
  await expect
    .poll(async () =>
      (await storedBeansNamed(page, BEANS.portion)).map(
        (bean) => bean.favourite,
      ),
    )
    .toEqual([true, true, true]);
  const bag = beanCard(page, BEANS.portion).first();
  // Compact names the day of freezing below the name, and what is left of all portions.
  await expect(beanCardHead(page, BEANS.portion)).toHaveAccessibleName(
    new RegExp(
      `^${BEANS.portion} ?, Frozen, since .+, 240 grams in 3 portions, Favourite$`,
    ),
  );
  // Numbered in the order they were made; a row names its weight and id,
  // and "Thaw" after it thaws that portion.
  const rows = bag.getByRole('list').getByRole('button');
  await expect(rows).toHaveCount(6);
  for (const [index, id] of ['ZP1', 'ZP2', 'ZP3'].entries()) {
    await expect(rows.nth(2 * index)).toHaveAccessibleName(
      `Portion ${index + 1}, 80 g, Frozen id ${id}`,
    );
    await expect(rows.nth(2 * index + 1)).toHaveAccessibleName(
      `Thaw, Portion ${index + 1}, ${id}`,
    );
  }
});

test('the last bean can be reached and tapped above the add button', async ({
  page,
}) => {
  await startWithBeans(page, { extraBeans: 30 });
  const list = page.locator(VIRTUAL_LIST).filter({ visible: true });
  const last = beanCard(page, BEANS.portionSource);
  const add = page
    .getByRole('button', { name: 'Add bean' })
    .filter({ visible: true });

  await scrollToEnd(list);
  await expect(last).toBeInViewport();
  await expect
    .poll(() => isUncovered(beanCardHead(page, BEANS.portionSource)))
    .toBe(true);
  await expect(async () => {
    const button = (await add.boundingBox())!;
    const card = (await last.boundingBox())!;
    expect(card.y + card.height).toBeLessThanOrEqual(button.y);
  }).toPass();
});

test('a photo that loads late moves the cards below it', async ({
  page,
  baseURL,
}) => {
  const photoUrl = `${baseURL}/assets/img/water-presets/empirical-water-spring.png`;
  await page.route(photoUrl, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.continue();
  });
  // The compact view, as delivered, has no picture.
  await page.addInitScript(() =>
    localStorage.setItem('CARD_LEVEL_BEANS', 'standard'),
  );
  await startWithBeans(page, { photoUrl });
  const blend = beanCard(page, BEANS.blend);
  // The list renders the card once it is near the screen.
  await expect(async () => {
    await page
      .locator(VIRTUAL_LIST)
      .filter({ visible: true })
      .evaluate((list) => {
        list
          .closest('ion-content')
          ?.shadowRoot?.querySelector('.inner-scroll')
          ?.scrollBy(0, 300);
      });
    await expect(blend).toHaveCount(1, { timeout: 200 });
  }).toPass();
  await expect(
    blend.getByRole('img', { includeHidden: true }).first(),
  ).toBeVisible();

  // The card after it, in the order by name.
  const next = beanCard(page, BEANS.thawed);
  await blend.evaluate((card) => card.scrollIntoView());
  await expect(async () => {
    const above = (await blend.boundingBox())!;
    const below = (await next.boundingBox())!;
    expect(below.y).toBeGreaterThanOrEqual(above.y + above.height);
  }).toPass();
});

test('high contrast keeps the ticked box and the chosen sort of the filter marked', async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await startWithBeans(page);
  await beanFilterButton(page).click();

  // The last state on stays ticked and is drawn again over the box of Ionic.
  const inStock = page.getByRole('checkbox', { name: /^In stock/ });
  await expect(inStock).toBeChecked();
  const ground = (locator: Locator, mark: 'box' | 'dot') =>
    locator.evaluate((control, which) => {
      const host = control.closest('ion-checkbox, ion-radio')!;
      return getComputedStyle(
        which === 'box'
          ? host
          : host.shadowRoot!.querySelector('.radio-inner')!,
        which === 'box' ? '::before' : null,
      ).backgroundColor;
    }, mark);
  const canvas = 'rgb(255, 255, 255)';
  expect(await ground(inStock, 'box')).not.toBe(canvas);
  const sorts = page.getByRole('radiogroup').first();
  const chosen = sorts.getByRole('radio', { checked: true });
  expect(await ground(chosen, 'dot')).not.toBe(canvas);

  // Scrolled, the line below the head is drawn in a colour of the system.
  await chosen.evaluate((radio) => radio.scrollIntoView({ block: 'start' }));
  await expect
    .poll(() =>
      chosen.evaluate((radio) => {
        const line = radio
          .closest('app-filter-sheet')!
          .querySelector('app-sheet-edge span.more');
        return line ? getComputedStyle(line, '::before').borderImageSource : '';
      }),
    )
    .toMatch(/canvastext|rgb\(0, 0, 0\)/i);
});
