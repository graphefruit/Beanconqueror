import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { BEANS } from './support/bean-data';
import { dialogsClosed, showTab } from './support/beans';
import {
  BREW_MILLS,
  BREW_PREPARATIONS,
  brewFilter,
  brewFilters,
  brewSegment,
  brewSorts,
  createBrewListDataSet,
  PRESSURE_PROFILE,
  shownBrews,
  startWithBrews,
  type BrewFilterSettings,
  type BrewListDataSet,
  type BrewListTestSettings,
} from './support/brew-list';
import { contrast, firstColour, type Rgb } from './support/colour';
import { seedDatabase } from './support/seed';
import { readStoredValue } from './support/stored-values';
import { generateDataSet } from './support/synthetic-data';

/**
 * An inactive filter, sort or collapse icon is a grey disc with a white symbol. The
 * symbol is read against the disc (4.5:1), and the disc, or its edge in dark
 * mode, stands out from the page and the cards (WCAG 1.4.11, 3:1).
 */
for (const dark of [false, true]) {
  const theme = dark ? 'dark' : 'light';
  test(`inactive list toolbar icons keep their contrast (${theme})`, async ({
    page,
  }) => {
    await seedDatabase(page, generateDataSet({ brews: 3, beans: 1, seed: 5 }));
    await page.goto('/');
    await page.getByRole('tab', { name: 'Brews', exact: true }).click();
    await page.evaluate(
      (on) => document.documentElement.classList.toggle('ion-palette-dark', on),
      dark,
    );

    const surfaces = await page.evaluate(() =>
      ['--bq-surface-page', '--bq-surface-card'].map((token) => {
        const probe = document.createElement('span');
        probe.style.color = `var(${token})`;
        document.body.append(probe);
        const colour = getComputedStyle(probe).color;
        probe.remove();
        return colour;
      }),
    );

    for (const name of [
      'Filter brews',
      'Sort brews',
      'Collapse brew list items',
    ]) {
      // The role sits on the native button in the shadow root; the icon is
      // slotted into its host.
      const icon = page
        .locator('ion-button')
        .filter({ has: page.getByRole('button', { name, exact: true }) })
        .locator('ion-icon');
      // The icon draws its SVG into its shadow root once it has loaded.
      await expect
        .poll(() =>
          icon.evaluate((el) => !!el.shadowRoot?.querySelector('svg')),
        )
        .toBe(true);
      const parts = await icon.evaluate((el) => {
        const svg = el.shadowRoot!.querySelector('svg')!;
        const disc = getComputedStyle(svg.querySelector('#bg, #shape')!);
        const glyph = getComputedStyle(
          [...svg.querySelectorAll('path')].pop()!,
        );
        return { disc: disc.fill, edge: disc.stroke, glyph: glyph.fill };
      });
      const disc = firstColour(parts.disc);
      const edge: Rgb = parts.edge === 'none' ? disc : firstColour(parts.edge);

      expect(contrast(firstColour(parts.glyph), disc)).toBeGreaterThanOrEqual(
        4.5,
      );
      for (const surface of surfaces) {
        expect(contrast(edge, firstColour(surface))).toBeGreaterThanOrEqual(3);
      }
    }
  });
}

/*
 * What the toolbar above the list does with the brews of `createBrewListDataSet`: the search,
 * the filter, the sort order and collapsing the cards. The cards are collapsed in most tests, so
 * that all five current brews are rendered at once.
 */

const ALL_CURRENT = [
  'favourite',
  'best',
  'blend',
  // Made at the same second: the stored order, reversed with the descending order.
  'sameTimeSecond',
  'sameTimeFirst',
];

function collapsedDataSet(
  settings: Partial<BrewListTestSettings> = {},
): BrewListDataSet {
  return createBrewListDataSet({
    brew_collapsed: { OPEN: true, ARCHIVED: true },
    ...settings,
  });
}

async function storedSettings(page: Page): Promise<BrewListTestSettings> {
  const [settings] =
    (await readStoredValue<BrewListTestSettings[]>(page, 'SETTINGS')) ?? [];
  return settings;
}

function toolbarButton(page: Page, name: string): Locator {
  return page.locator('brew').getByRole('button', { name, exact: true });
}

test('collapsing the cards is kept per segment', async ({ page }) => {
  await startWithBrews(page);
  const collapse = toolbarButton(page, 'Collapse brew list items');
  await expect(collapse).toHaveAttribute('aria-pressed', 'false');
  await collapse.click();
  await expect(collapse).toHaveAttribute('aria-pressed', 'true');
  await expect
    .poll(async () => (await storedSettings(page)).brew_collapsed)
    .toEqual({ OPEN: true, ARCHIVED: false });
  await expect.poll(() => shownBrews(page)).toEqual(ALL_CURRENT);

  await showTab(brewSegment(page, 'Archive'));
  await expect(collapse).toHaveAttribute('aria-pressed', 'false');
});

const SORTS: { after: string; label: string; ascending: string[] }[] = [
  {
    after: 'BREW_DATE',
    label: 'Creation Date',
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
    label: 'Bean name',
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
    label: 'Preparation method',
    ascending: [
      'best',
      'sameTimeFirst',
      'favourite',
      'blend',
      'sameTimeSecond',
    ],
  },
];

for (const { after, label, ascending } of SORTS) {
  test(`the brews sort by ${label}, ascending and descending`, async ({
    page,
  }) => {
    await startWithBrews(
      page,
      collapsedDataSet({ brew_sort: brewSorts(after, 'ASCENDING') }),
    );
    await expect.poll(() => shownBrews(page)).toEqual(ascending);
    await expect(toolbarButton(page, 'Sort brews (active)')).toBeVisible();

    await toolbarButton(page, 'Sort brews (active)').click();
    await page.getByText('Descending', { exact: true }).click();
    await page.getByRole('button', { name: 'Apply filter' }).click();
    await dialogsClosed(page);
    // Equal values keep the stored order, which the descending order reverses.
    await expect.poll(() => shownBrews(page)).toEqual([...ascending].reverse());
    await expect
      .poll(async () => (await storedSettings(page)).brew_sort.OPEN)
      .toEqual({ sort_after: after, sort_order: 'DESCENDING' });
    await expect(
      toolbarButton(
        page,
        after === 'BREW_DATE' ? 'Sort brews' : 'Sort brews (active)',
      ),
    ).toBeVisible();
  });
}

test('a stored unknown sort order shows no brews', async ({ page }) => {
  await startWithBrews(
    page,
    collapsedDataSet({ brew_sort: brewSorts('UNKOWN', 'UNKOWN') }),
  );
  await expect(
    page.getByRole('tab', { name: 'Current, 0 of 5 shown' }),
  ).toBeVisible();
  await expect(
    page.locator('brew').getByText('No brews added yet'),
  ).toBeVisible();
  // The toolbar stays, so the sort order can be changed back.
  await expect(toolbarButton(page, 'Sort brews (active)')).toBeVisible();
  expect(await shownBrews(page)).toEqual([]);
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
    const data = collapsedDataSet();
    data.SETTINGS[0].brew_filter = brewFilters(filter(data));
    await startWithBrews(page, data);
    await expect.poll(() => shownBrews(page)).toEqual(shown);
    await expect(
      page.getByRole('tab', { name: `Current, ${shown.length} of 5 shown` }),
    ).toBeVisible();
    await expect(toolbarButton(page, 'Filter brews (active)')).toBeVisible();
  });
}

test('the filter sheet filters, stores and resets the filter', async ({
  page,
}) => {
  await startWithBrews(page, collapsedDataSet());
  await toolbarButton(page, 'Filter brews').click();
  await page.getByRole('switch', { name: 'Only favorites' }).click();
  await page.getByRole('button', { name: 'Apply filter' }).click();
  await dialogsClosed(page);
  await expect.poll(() => shownBrews(page)).toEqual(['favourite']);
  await expect
    .poll(async () => (await storedSettings(page)).brew_filter.OPEN)
    .toEqual(brewFilter({ favourite: true }));
  // The archived brews keep their own filter.
  expect((await storedSettings(page)).brew_filter.ARCHIVED).toEqual(
    brewFilter(),
  );

  await toolbarButton(page, 'Filter brews (active)').click();
  await page.getByRole('button', { name: 'Reset filter' }).click();
  await dialogsClosed(page);
  await expect.poll(() => shownBrews(page)).toEqual(ALL_CURRENT);
  await expect(toolbarButton(page, 'Filter brews')).toBeVisible();
});

test('the search finds notes, preparation methods, roasters and origins', async ({
  page,
}) => {
  await startWithBrews(page, collapsedDataSet());
  const search = page.getByRole('searchbox', { name: 'Search brews' });
  for (const [text, shown] of [
    ['fruity', ['favourite']],
    ['ESPRESSO', ['best', 'sameTimeFirst']],
    // The roaster of "Alpha Filter".
    ['nord', ['favourite', 'sameTimeSecond']],
    // A country of "Gamma Blend"; not the bean "Äthiopien Natural".
    ['ethiopia', ['blend']],
  ] as const) {
    await search.fill(text);
    await expect.poll(() => shownBrews(page)).toEqual(shown);
    await expect(
      page.getByRole('tab', {
        name: `Current, ${shown.length} of 5 shown`,
      }),
    ).toBeVisible();
    await expect(toolbarButton(page, 'Filter brews (active)')).toBeVisible();
  }

  // Each segment has its own search.
  await showTab(brewSegment(page, 'Archive'));
  await expect(search).toHaveValue('');
  await expect
    .poll(() => shownBrews(page))
    .toEqual(['archivedBean', 'archivedMill', 'archivedPreparation']);
});
