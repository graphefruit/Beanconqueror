import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { expectNoAxeViolations } from './support/axe';
import { BEANS } from './support/bean-data';
import { dialogsClosed } from './support/beans';
import {
  BREW_MILLS,
  BREW_PREPARATIONS,
  brewFilter,
  brewFilterButton,
  brewFilters,
  brewFilterSheet,
  brewPropertyRow,
  brewPropertySheet,
  brewSearch,
  brewSorts,
  createBrewListDataSet,
  openBrewProperty,
  PRESSURE_PROFILE,
  shownBrews,
  startWithBrews,
  type BrewFilterSettings,
  type BrewListDataSet,
  type BrewListTestSettings,
} from './support/brew-list';
import { readStoredValue } from './support/stored-values';

/*
 * The head of the brew list with the brews of `createBrewListDataSet`: the search, the
 * one sheet "Sort and filter" and the chips of the filters set. The page is tall enough that all
 * brews are rendered at once.
 */

test.use({ viewport: { width: 390, height: 2000 } });

const ALL_CURRENT = [
  'favourite',
  'best',
  'blend',
  // Made at the same second: the stored order, reversed with the descending order.
  'sameTimeSecond',
  'sameTimeFirst',
];

async function storedSettings(page: Page): Promise<BrewListTestSettings> {
  const [settings] =
    (await readStoredValue<BrewListTestSettings[]>(page, 'SETTINGS')) ?? [];
  return settings;
}

/** The button of the sheet that shows what it chose: "Show 2 brews". */
function applyButton(page: Page): Locator {
  return brewFilterSheet(page).getByRole('button', { name: /^Show / });
}

const SORTS: {
  after: string;
  label: string;
  other: string;
  ascending: string[];
}[] = [
  {
    after: 'BREW_DATE',
    label: 'Date',
    other: 'Newest first',
    ascending: [
      'sameTimeFirst',
      'sameTimeSecond',
      'blend',
      'best',
      'favourite',
    ],
  },
  {
    after: 'RATING',
    label: 'Rating',
    other: 'Best first',
    ascending: [
      'best',
      'sameTimeFirst',
      'sameTimeSecond',
      'favourite',
      'blend',
    ],
  },
  {
    // "Electric grinder" before "Hand grinder".
    after: 'GRINDER',
    label: 'Grinder',
    other: 'Z to A',
    ascending: [
      'best',
      'blend',
      'favourite',
      'sameTimeFirst',
      'sameTimeSecond',
    ],
  },
  {
    // By character code of the upper-case names: "Ä" comes after "Z".
    after: 'BEAN_NAME',
    label: 'Bean Type',
    other: 'Z to A',
    ascending: [
      'favourite',
      'sameTimeSecond',
      'sameTimeFirst',
      'blend',
      'best',
    ],
  },
  {
    after: 'PREPARATION',
    label: 'Preparation',
    other: 'Z to A',
    ascending: [
      'best',
      'sameTimeFirst',
      'favourite',
      'blend',
      'sameTimeSecond',
    ],
  },
];

for (const { after, label, other, ascending } of SORTS) {
  test(`the brews sort by ${label}, both ways`, async ({ page }) => {
    await startWithBrews(
      page,
      createBrewListDataSet({ brew_sort: brewSorts(after, 'ASCENDING') }),
    );
    await expect.poll(() => shownBrews(page)).toEqual(ascending);

    await brewFilterButton(page).click();
    await expect(
      page.getByRole('radio', { name: label, exact: true }),
    ).toBeChecked();
    await page.getByRole('radio', { name: other, exact: true }).click();
    await applyButton(page).click();
    await dialogsClosed(page);
    // Equal values keep the stored order, which the descending order reverses.
    await expect.poll(() => shownBrews(page)).toEqual([...ascending].reverse());
    await expect
      .poll(async () => (await storedSettings(page)).brew_sort.OPEN)
      .toEqual({ sort_after: after, sort_order: 'DESCENDING' });
    // A sort is no filter.
    await expect(
      page.getByRole('button', { name: /^\d+ filters?, / }),
    ).toHaveCount(0);
  });
}

test('a stored unknown sort order shows no brews until a sort is chosen', async ({
  page,
}) => {
  await startWithBrews(
    page,
    createBrewListDataSet({ brew_sort: brewSorts('UNKOWN', 'UNKOWN') }),
  );
  await expect(page.getByText('No brews added yet')).toBeVisible();
  expect(await shownBrews(page)).toEqual([]);

  await brewFilterButton(page).click();
  await applyButton(page).click();
  await dialogsClosed(page);
  await expect.poll(() => shownBrews(page)).toEqual(ALL_CURRENT);
});

const FILTERS: {
  what: string;
  filter: (data: BrewListDataSet) => Partial<BrewFilterSettings>;
  shown: string[];
}[] = [
  {
    what: 'favourites',
    filter: () => ({ favourite: true }),
    shown: ['favourite'],
  },
  { what: 'best brews', filter: () => ({ best_brew: true }), shown: ['best'] },
  {
    what: 'a bean',
    filter: (data) => ({
      bean: [data.BEANS.find((bean) => bean.name === BEANS.alpha)!.config.uuid],
    }),
    shown: ['favourite', 'sameTimeSecond'],
  },
  {
    what: 'a grinder',
    filter: (data) => ({
      mill: [
        data.MILL.find((mill) => mill.name === BREW_MILLS.electric)!.config
          .uuid,
      ],
    }),
    shown: ['best', 'blend'],
  },
  {
    what: 'a preparation method',
    filter: (data) => ({
      method_of_preparation: [
        data.PREPARATION.find(
          (preparation) => preparation.name === BREW_PREPARATIONS.espresso,
        )!.config.uuid,
      ],
    }),
    shown: ['best', 'sameTimeFirst'],
  },
  {
    what: 'a rating range',
    filter: () => ({ rating: { lower: 3, upper: 4 } }),
    shown: ['favourite', 'sameTimeSecond', 'sameTimeFirst'],
  },
  {
    what: 'a pressure profile',
    filter: () => ({ profiles: [PRESSURE_PROFILE] }),
    shown: ['best'],
  },
];

for (const { what, filter, shown } of FILTERS) {
  test(`a stored filter of ${what} shows the matching brews and counts them`, async ({
    page,
  }) => {
    const data = createBrewListDataSet();
    data.SETTINGS[0].brew_filter = brewFilters(filter(data));
    await startWithBrews(page, data);
    await expect.poll(() => shownBrews(page)).toEqual(shown);
    await expect(
      page.getByRole('group', { name: 'Limits' }).getByRole('button'),
    ).toHaveCount(1);
    await expect(
      page
        .getByRole('paragraph')
        .filter({ hasText: new RegExp(`^${shown.length} of 8 brews$`) }),
    ).toBeVisible();
    await expect(brewFilterButton(page)).toHaveAccessibleName(
      'Sort and filter, sorted by Newest first, 1 filter set',
    );
  });
}

test('the sheet filters by a state and a property, stores the filter, and the × of its chip removes it', async ({
  page,
}) => {
  await startWithBrews(page);
  await brewFilterButton(page).click();
  await page.getByRole('checkbox', { name: 'Only favourites, 1' }).click();
  await expect(applyButton(page)).toHaveAccessibleName('Show 1 brew');
  await page.getByRole('checkbox', { name: 'Only favourites, 1' }).click();

  await brewPropertyRow(page, 'Grinder').click();
  await brewPropertySheet(page, 'Grinder')
    .getByRole('checkbox', { name: BREW_MILLS.electric })
    .click();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(brewPropertyRow(page, 'Grinder')).toHaveAccessibleName(
    `Grinder, ${BREW_MILLS.electric}`,
  );
  await applyButton(page).click();
  await dialogsClosed(page);
  await expect.poll(() => shownBrews(page)).toEqual(['best', 'blend']);
  const millUuid = (await storedSettings(page)).brew_filter.OPEN.mill;
  expect(millUuid).toHaveLength(1);
  // The archived brews keep the filter they had.
  expect((await storedSettings(page)).brew_filter.ARCHIVED).toEqual(
    brewFilter(),
  );

  await page
    .getByRole('button', {
      name: `${BREW_MILLS.electric}, remove filter`,
      exact: true,
    })
    .click();
  await expect.poll(() => shownBrews(page)).toEqual(ALL_CURRENT);
  await expect
    .poll(async () => (await storedSettings(page)).brew_filter.OPEN)
    .toEqual(brewFilter());
});

test('the sheet of a property offers the grinders by name, the archived under their head', async ({
  page,
}) => {
  await startWithBrews(page);
  await openBrewProperty(page, 'Grinder');
  await expect(
    brewPropertySheet(page, 'Grinder').getByRole('checkbox'),
  ).toHaveText([BREW_MILLS.electric, BREW_MILLS.hand, BREW_MILLS.archived]);
});

test('the search finds notes, preparation methods, roasters and origins, archived hits under their head', async ({
  page,
}) => {
  await startWithBrews(page);
  for (const [text, shown, count] of [
    ['fruity', ['favourite'], 1],
    ['ESPRESSO', ['best', 'sameTimeFirst'], 2],
    // The roaster of "Alpha Filter", also of the brew of the archived grinder.
    ['nord', ['favourite', 'sameTimeSecond', 'archivedMill'], 3],
    // A country of "Gamma Blend"; not the bean "Äthiopien Natural".
    ['ethiopia', ['blend'], 1],
  ] as const) {
    await brewSearch(page).fill(text);
    await expect.poll(() => shownBrews(page)).toEqual(shown);
    // The live region announces the count too; only the line in the list counts.
    await expect(
      page
        .getByRole('paragraph')
        .filter({ hasText: new RegExp(`^${count} of 8 brews$`) }),
    ).toBeVisible();
  }
  await brewSearch(page).fill('nord');
  await expect(
    page.getByRole('heading', { name: 'Archived, 1 brew' }),
  ).toBeVisible();
});

test('the bean filter is a page of the sheet that lists every bean with its facts, the archived ones under their head', async ({
  page,
}) => {
  await startWithBrews(page);
  await openBrewProperty(page, 'Bean Type');
  const chooser = brewPropertySheet(page, 'Bean Type');
  // A page of the sheet, which leads back to it.
  const back = chooser.getByRole('button', {
    name: 'Back to Sort and filter',
  });
  await expect(back).toBeFocused();
  await expect(
    chooser.getByRole('heading', { name: /^Archived, \d+ beans?$/ }),
  ).toBeVisible();
  // A box named in the order of its row: name, roaster, roast date, consumed, roast type.
  const alpha = chooser.getByRole('checkbox', {
    name: new RegExp(
      `^${BEANS.alpha} ?, Rösterei Nord, Roast date: .+, Consumed: `,
    ),
  });
  await expect(alpha).toHaveAttribute('aria-checked', 'false');
  const clear = chooser.getByRole('button', { name: 'Clear selection' });
  // Only offered while there is something to clear.
  await expect(clear).toHaveCount(0);
  await alpha.click();
  await expect(alpha).toHaveAttribute('aria-checked', 'true');
  await expect(clear).toBeVisible();
  // The foot counts what the page ticks.
  await expect(
    chooser.getByRole('button', { name: /^Show 2 brews$/ }),
  ).toBeVisible();

  await chooser
    .getByRole('textbox')
    .or(chooser.getByRole('searchbox'))
    .fill('iota');
  const archived = chooser.getByRole('checkbox', {
    name: new RegExp(`^${BEANS.archived}`),
  });
  await archived.click();
  await back.click();
  await expect(brewPropertyRow(page, 'Bean Type')).toHaveAccessibleName(
    `Bean Type, ${BEANS.alpha}, ${BEANS.archived}`,
  );
  await expect(brewPropertyRow(page, 'Bean Type')).toBeFocused();
});

test('the bean filter ticks all bags of a coffee with one box and keeps each by itself', async ({
  page,
}) => {
  const data = createBrewListDataSet();
  const bags = data.BEANS.filter((bean) =>
    [BEANS.alpha, BEANS.archived].includes(bean.name as never),
  );
  for (const bag of bags) {
    Object.assign(bag, { packGroupId: 'coffee' });
  }
  await startWithBrews(page, data);
  await openBrewProperty(page, 'Bean Type');
  const chooser = brewPropertySheet(page, 'Bean Type');
  const all = chooser.getByRole('checkbox', {
    name: `All bags, 2, of ${BEANS.alpha}`,
  });
  const archived = chooser.getByRole('checkbox', {
    name: new RegExp(`^${BEANS.archived} ?, Archived, `),
  });

  await archived.click();
  await expect(all).toHaveAttribute('aria-checked', 'mixed');
  await all.click();
  await expect(all).toHaveAttribute('aria-checked', 'true');
  await expectNoAxeViolations(page);
  await chooser.getByRole('button', { name: /^Show / }).click();
  await dialogsClosed(page);
  await expect
    .poll(async () =>
      [...(await storedSettings(page)).brew_filter.OPEN.bean].sort(),
    )
    .toEqual(bags.map((bag) => bag.config.uuid).sort());
});

test.describe('with the largest text 320 wide', () => {
  test.use({ textSize: '200%', viewport: { width: 320, height: 700 } });

  test('the count of the filters set leaves the symbol of the button readable', async ({
    page,
  }) => {
    const data = createBrewListDataSet();
    data.SETTINGS[0].brew_filter = brewFilters(FILTERS[0].filter(data));
    await startWithBrews(page, data);
    const button = brewFilterButton(page);
    await expect(button).toHaveAccessibleName(/, 1 filter set$/);

    const boxes = await button.evaluate((inner) => {
      const host = (inner.getRootNode() as ShadowRoot).host.closest(
        'app-header-button',
      )!;
      const box = (element: Element) => {
        const { left, top, right, bottom } = element.getBoundingClientRect();
        return { left, top, right, bottom };
      };
      return {
        button: box(host.querySelector('ion-button')!),
        icon: box(host.querySelector('ion-icon')!),
        badge: box(host.querySelector('.badge')!),
      };
    });
    const { button: outer, icon, badge } = boxes;
    // The button keeps its 44 and the symbol its 24 at every text size.
    expect(Math.round(outer.right - outer.left)).toBe(44);
    expect(Math.round(outer.bottom - outer.top)).toBe(44);
    expect(Math.round(icon.right - icon.left)).toBe(24);
    // The count stays in the top end corner: it covers at most a fifth of
    // the symbol and none of its lower half.
    const covered =
      Math.max(
        0,
        Math.min(icon.right, badge.right) - Math.max(icon.left, badge.left),
      ) *
      Math.max(
        0,
        Math.min(icon.bottom, badge.bottom) - Math.max(icon.top, badge.top),
      );
    const area = (icon.right - icon.left) * (icon.bottom - icon.top);
    expect(covered / area).toBeLessThanOrEqual(0.2);
    expect(badge.bottom).toBeLessThanOrEqual((icon.top + icon.bottom) / 2);
    expect(badge.top).toBeGreaterThanOrEqual(outer.top);
    expect(badge.right).toBeLessThanOrEqual(outer.right + 0.5);
    // Below the last symbol of the bar, in line with it.
    const view = await page
      .getByRole('button', { name: /^View/ })
      .filter({ visible: true })
      .boundingBox();
    expect(Math.round(view!.x)).toBe(Math.round(outer.left));
  });
});
