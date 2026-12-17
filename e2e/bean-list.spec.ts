import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { BEANS, ROASTER_NORTH } from './support/bean-data';
import {
  beanAction,
  beanCard,
  beanCardHead,
  beanCards,
  beanFilterButton,
  beanNames,
  dialogsClosed,
  longPress,
  openBeanFilter,
  searchBeans,
  showBeanSegment,
  startWithBeans,
  storedBeanFilters,
  storedBeansNamed,
} from './support/beans';
import { isUncovered, scrollToEnd, VIRTUAL_LIST } from './support/virtual-list';

/**
 * The bean list of V5 (T1–T3): the beans in stock by name, frozen, archived
 * and favourite beans by the boxes under "Filter" in the sheet "Sort and
 * filter", one line while filters are set, a search over all states, and
 * the card with its bar, its actions at the end and the sheet "More
 * actions". The list only renders the cards near the screen.
 */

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

test('the list shows the beans in stock by name, each card with its bar, rating and bean age', async ({
  page,
}) => {
  await startWithBeans(page);

  // Without a sort order the names are compared as the language does: "Ä"
  // follows "A".
  await expect
    .poll(async () => (await beanNames(page)).slice(0, 4))
    .toEqual(STOCK.slice(0, 4));
  // 213.5 g of 250 g left at 18.25 g a brew: the words are said, not shown.
  const alpha = beanCard(page, BEANS.alpha);
  await expect(beanCardHead(page, BEANS.alpha)).toHaveAccessibleName(
    new RegExp(
      `^${BEANS.alpha} ?, ${ROASTER_NORTH}.*, Remaining, enough for 11 brews, Favourite, Bean age 10 Days$`,
    ),
  );
  // Shown is only the bar: the words are in the name alone.
  const shown = await alpha.evaluate((card) => {
    const copy = card.cloneNode(true) as HTMLElement;
    copy.querySelectorAll('.visually-hidden').forEach((one) => one.remove());
    return copy.textContent ?? '';
  });
  expect(shown).not.toContain('enough for');
  await expect(alpha).toContainText('10 Days');
  // More used than the bag held: an empty bar.
  await expect(beanCardHead(page, BEANS.overused)).toHaveAccessibleName(
    /, Remaining: empty,/,
  );
  // Without a weight there is no bar.
  await expect(beanCardHead(page, BEANS.ethiopia)).not.toHaveAccessibleName(
    /Remaining/,
  );
  await expect(page.getByRole('tab', { name: /^Available/ })).toHaveCount(0);
});

test('frozen and archived beans show by the boxes under "Filter"; a chip for each, and "Reset all"', async ({
  page,
}) => {
  await startWithBeans(page);
  await openBeanFilter(page);
  const filter = sheet(page).getByRole('group', { name: 'Filter' });
  const boxes = ['Only favourites, 1', 'Frozen, 4', 'Archive, 3'];
  await expect(filter.getByRole('checkbox')).toHaveCount(boxes.length);
  for (const [index, name] of boxes.entries()) {
    await expect(filter.getByRole('checkbox').nth(index)).toHaveAccessibleName(
      name,
    );
  }
  await sheet(page).getByRole('button', { name: 'Close' }).click();
  await dialogsClosed(page);

  await showBeanSegment(page, 'Frozen');
  // The three portions of one bag share a card.
  await expect(beanCards(page)).toHaveCount(2);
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

  // From two chips on "Reset all" ends the line; the message brings them back.
  await (
    await openBeanFilter(page)
  )
    .getByRole('checkbox', { name: /^Frozen,/ })
    .click();
  await sheet(page)
    .getByRole('button', { name: /^Show / })
    .click();
  await dialogsClosed(page);
  await expect(chips).toHaveText(['Frozen', 'Archive', 'Reset all']);
  await page.getByRole('button', { name: 'Reset all', exact: true }).click();
  await expect
    .poll(async () => (await beanNames(page)).slice(0, 2))
    .toEqual(STOCK.slice(0, 2));
  await expect(page.getByRole('group', { name: 'Limits' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(chips).toHaveText(['Frozen', 'Archive', 'Reset all']);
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
  await expect(beanCardHead(page, BEANS.frozen)).toHaveAccessibleName(
    new RegExp(`^${BEANS.frozen} ?, Frozen, EF1`),
  );
  await expect(
    page.getByRole('paragraph').filter({ hasText: /^2 of \d+ beans$/ }),
  ).toBeVisible();

  await searchBeans(page, 'nothing like it');
  await expect(beanCards(page)).toHaveCount(0);
  await expect(page.getByText('No hits for “nothing like it”.')).toBeVisible();
  await page.getByRole('button', { name: 'Reset filters' }).click();
  await expect(page.getByRole('searchbox')).toHaveValue('');
  await expect(beanCard(page, BEANS.alpha)).toBeVisible();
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

test('an opened card ends with Edit, Brew and "…"; a long press opens the same sheet', async ({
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
  const names = ['Edit', 'Brew', `More actions for ${BEANS.alpha}`];
  await expect(bar).toHaveCount(names.length);
  for (const [index, name] of names.entries()) {
    await expect(bar.nth(index)).toHaveAccessibleName(name);
  }
  await alpha
    .getByRole('button', { name: `More actions for ${BEANS.alpha}` })
    .click();
  await expect(page.getByRole('dialog', { name: BEANS.alpha })).toBeVisible();
  // Ionic slots the entries into the dialog: the page is their scope.
  const menu = page;
  // Details and editing first, deleting last.
  await expect(menu.getByRole('menuitem').first()).toHaveAccessibleName(
    'Details',
  );
  await expect(menu.getByRole('menuitem').last()).toHaveAccessibleName(
    'Delete',
  );
  await expect(
    menu.getByRole('menuitem', { name: 'Buy again', exact: true }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await dialogsClosed(page);

  await longPress(page, beanCard(page, BEANS.small));
  await expect(page.getByRole('dialog', { name: BEANS.small })).toBeVisible();
});

test('the card of a frozen bag lists its portions, each with its own sheet', async ({
  page,
}) => {
  await startWithBeans(page);
  await showBeanSegment(page, 'Frozen');

  await beanAction(page, BEANS.portion, 'Favourite');
  await dialogsClosed(page);
  await expect
    .poll(async () =>
      (await storedBeansNamed(page, BEANS.portion)).map(
        (bean) => bean.favourite,
      ),
    )
    .toEqual([true, false, false]);
  const bag = beanCard(page, BEANS.portion).first();
  await expect(bag.getByText(/^Frozen on /)).toBeVisible();
  // Numbered in the order they were made; a row names its weight and id.
  const rows = bag.getByRole('list').getByRole('button');
  await expect(rows).toHaveCount(3);
  for (const [index, id] of ['ZP1', 'ZP2', 'ZP3'].entries()) {
    await expect(rows.nth(index)).toHaveAccessibleName(
      `Portion ${index + 1}, 80 g, Frozen id ${id}`,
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
