import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { beanCardValue, dialogsClosed, showTab } from './support/beans';
import { headingOutline } from './support/headings';
import {
  createRoastingDataSet,
  GREEN_BEANS,
  greenBeanCard,
  greenBeanCards,
  greenBeanNames,
  greenBeanSegment,
  sectionTab,
  startWithGreenBeans,
} from './support/roasting';
import { readStoredValue } from './support/stored-values';

/**
 * Characterization of the green bean page as it works today: the tabs "Roastable" and
 * "Archive", what a card shows, the search and the sorting.
 */

const values = (page: Page, name: string) => {
  const card = greenBeanCard(page, name);
  return Promise.all(
    ['Buy date', 'Cost', 'Roast count', 'Consumed'].map(async (label) =>
      (await beanCardValue(card, label).innerText()).trim(),
    ),
  );
};

async function search(page: Page, text: string): Promise<void> {
  const field = page.getByRole('searchbox', { name: 'Search green beans' });
  await field.fill(text);
  await field.blur();
}

async function sortBy(
  page: Page,
  order: 'Ascending' | 'Descending' | null,
  after: 'Bean name' | 'Creation date' | 'Purchase date' | null,
): Promise<void> {
  await page.getByRole('button', { name: /^Sort green beans/ }).click();
  await expect(
    page.getByRole('dialog', { name: 'Sort green beans' }),
  ).toBeVisible();
  // Ionic puts the content of a sheet into its dialog through a slot, so it is found by element.
  const sheet = page.locator('app-green-bean-sort');
  await sheet.getByRole('button', { name: 'Apply filter' }).click({
    trial: true,
  });
  // The directions and criteria are buttons that tell whether they are chosen.
  if (order) {
    const button = sheet.getByRole('button', { name: order, exact: true });
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
  }
  if (after) {
    const button = sheet.getByRole('button', { name: after, exact: true });
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
  }
  await sheet.getByRole('button', { name: 'Apply filter' }).click();
  await dialogsClosed(page);
}

test('the green bean page lists the roastable green beans by name with their use', async ({
  page,
}) => {
  await startWithGreenBeans(page);

  await expect(sectionTab(page, 'Green Beans')).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(greenBeanSegment(page, 'Roastable')).toHaveAttribute(
    'aria-selected',
    'true',
  );
  expect(await greenBeanNames(page)).toEqual([
    GREEN_BEANS.brazil,
    GREEN_BEANS.ethiopia,
    GREEN_BEANS.kenya,
  ]);
  expect(
    (await headingOutline(page)).filter(({ level }) => level <= 2),
  ).toEqual(
    expect.arrayContaining([
      { level: 1, name: 'Green Beans' },
      { level: 2, name: GREEN_BEANS.brazil },
      { level: 2, name: GREEN_BEANS.ethiopia },
      { level: 2, name: GREEN_BEANS.kenya },
    ]),
  );

  // Consumed counts the green bean weight of the roasts; the total is not formatted.
  expect(await values(page, GREEN_BEANS.brazil)).toEqual([
    '30.01.2026',
    '45',
    '2',
    '1,500g of 5000g (3,500g)',
  ]);
  expect(await values(page, GREEN_BEANS.ethiopia)).toEqual([
    '-',
    '-',
    '0',
    '0g of 1000g (1,000g)',
  ]);
  // Four frozen portions of one bag count as one roast.
  expect(await values(page, GREEN_BEANS.kenya)).toEqual([
    '19.02.2026',
    '30',
    '1',
    '400g of 2000g (1,600g)',
  ]);
  // Only a rated green bean shows its stars.
  await expect(
    greenBeanCard(page, GREEN_BEANS.brazil).getByRole('img', {
      name: 'Rating: 4 of 5 stars',
    }),
  ).toBeVisible();
  await expect(
    greenBeanCard(page, GREEN_BEANS.kenya).getByRole('img'),
  ).toHaveCount(0);

  await showTab(greenBeanSegment(page, 'Archive'));
  expect(await greenBeanNames(page)).toEqual([GREEN_BEANS.sumatra]);
});

test('the archive tab follows the setting for archived green beans, its list the one for archived beans', async ({
  page,
}) => {
  const data = createRoastingDataSet({ show_archived_green_beans: false });
  await startWithGreenBeans(page, data);
  await expect(greenBeanSegment(page, 'Roastable')).toBeVisible();
  await expect(greenBeanSegment(page, 'Archive')).toHaveCount(0);

  await page.goto('about:blank');
  const [settings] = createRoastingDataSet().SETTINGS;
  await startWithGreenBeans(page, {
    ...data,
    SETTINGS: [{ ...settings, show_archived_beans: false }],
  });
  await showTab(greenBeanSegment(page, 'Archive'));
  // The tab is there, but shows neither the archived green bean nor a hint.
  await expect(greenBeanCards(page)).toHaveCount(0);
  await expect(page.getByText("You've got no archived beans.")).toHaveCount(0);
  await expect(
    page.getByRole('searchbox', { name: 'Search green beans' }),
  ).toHaveCount(0);
});

test('empty tabs say so and have neither search nor sorting', async ({
  page,
}) => {
  const data = createRoastingDataSet();
  await startWithGreenBeans(page, {
    ...data,
    GREEN_BEANS: data.GREEN_BEANS.filter((bean) => bean.finished),
  });

  await expect(greenBeanCards(page)).toHaveCount(0);
  await expect(page.getByText("You're out of fresh beans!")).toBeVisible();
  await expect(
    page.getByRole('searchbox', { name: 'Search green beans' }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: /^Sort green beans/ }),
  ).toHaveCount(0);

  await showTab(greenBeanSegment(page, 'Archive'));
  expect(await greenBeanNames(page)).toEqual([GREEN_BEANS.sumatra]);

  await page.goto('about:blank');
  await startWithGreenBeans(page, {
    ...data,
    GREEN_BEANS: data.GREEN_BEANS.filter((bean) => !bean.finished),
  });
  await showTab(greenBeanSegment(page, 'Archive'));
  await expect(greenBeanCards(page)).toHaveCount(0);
  await expect(page.getByText("You've got no archived beans.")).toBeVisible();
});

test('the search finds name, notes, flavours and article number of its own tab', async ({
  page,
}) => {
  await startWithGreenBeans(page);

  for (const [text, found] of [
    ['kenya', [GREEN_BEANS.kenya]],
    ['cooperative', [GREEN_BEANS.brazil]],
    ['jasmine', [GREEN_BEANS.ethiopia]],
    ['40063813', [GREEN_BEANS.brazil]],
    // The website and the origin are not searched.
    ['example.com', []],
    ['Sumatra', []],
  ] as const) {
    await search(page, text);
    await expect
      .poll(() => greenBeanNames(page), { message: text })
      .toEqual(found);
  }
  // A search without a hit keeps the field and the sorting.
  await expect(
    page.getByRole('button', { name: 'Sort green beans (active)' }),
  ).toBeVisible();
  // The hint for an empty tab is shown for no hit as well.
  await expect(page.getByText("You're out of fresh beans!")).toBeVisible();

  // The archive has a search of its own.
  await showTab(greenBeanSegment(page, 'Archive'));
  expect(await greenBeanNames(page)).toEqual([GREEN_BEANS.sumatra]);
  await expect(
    page.getByRole('searchbox', { name: 'Search green beans' }),
  ).toHaveValue('');
  await search(page, 'Mandheling');
  await expect.poll(() => greenBeanNames(page)).toEqual([GREEN_BEANS.sumatra]);
});

test('the sorting orders the tab and is stored per tab', async ({ page }) => {
  await startWithGreenBeans(page);
  await expect(
    page.getByRole('button', { name: 'Sort green beans', exact: true }),
  ).toBeVisible();

  const orders: [
    Parameters<typeof sortBy>[1],
    Parameters<typeof sortBy>[2],
    string[],
  ][] = [
    // Choosing only an order sorts by name.
    [
      'Descending',
      null,
      [GREEN_BEANS.kenya, GREEN_BEANS.ethiopia, GREEN_BEANS.brazil],
    ],
    [
      'Ascending',
      null,
      [GREEN_BEANS.brazil, GREEN_BEANS.ethiopia, GREEN_BEANS.kenya],
    ],
    // "Ascending" by a date puts the newest first; no date comes last.
    [
      null,
      'Purchase date',
      [GREEN_BEANS.kenya, GREEN_BEANS.brazil, GREEN_BEANS.ethiopia],
    ],
    [
      null,
      'Creation date',
      [GREEN_BEANS.brazil, GREEN_BEANS.kenya, GREEN_BEANS.ethiopia],
    ],
    [
      'Descending',
      null,
      [GREEN_BEANS.ethiopia, GREEN_BEANS.kenya, GREEN_BEANS.brazil],
    ],
  ];
  for (const [order, after, names] of orders) {
    await sortBy(page, order, after);
    await expect
      .poll(() => greenBeanNames(page), { message: `${order} ${after}` })
      .toEqual(names);
  }
  await expect(
    page.getByRole('button', { name: 'Sort green beans (active)' }),
  ).toBeVisible();
  const sorting = async () =>
    (
      await readStoredValue<
        { green_bean_sort: Record<string, Record<string, string>> }[]
      >(page, 'SETTINGS')
    )?.[0].green_bean_sort;
  await expect.poll(sorting).toEqual({
    OPEN: { sort_after: 'CREATION DATE', sort_order: 'DESCENDING' },
    ARCHIVED: { sort_after: 'UNKOWN', sort_order: 'UNKOWN' },
  });

  // "Reset filter" goes back to the order by name.
  await page.getByRole('button', { name: 'Sort green beans (active)' }).click();
  await page.getByRole('button', { name: 'Reset filter' }).click();
  await dialogsClosed(page);
  await expect
    .poll(() => greenBeanNames(page))
    .toEqual([GREEN_BEANS.brazil, GREEN_BEANS.ethiopia, GREEN_BEANS.kenya]);
  await expect.poll(sorting).toEqual({
    OPEN: { sort_after: 'UNKOWN', sort_order: 'UNKOWN' },
    ARCHIVED: { sort_after: 'UNKOWN', sort_order: 'UNKOWN' },
  });
});

test('a stored sorting is used on the next start', async ({ page }) => {
  const data = createRoastingDataSet({
    green_bean_sort: {
      OPEN: { sort_after: 'PURCHASE DATE', sort_order: 'DESCENDING' },
      ARCHIVED: { sort_after: 'UNKOWN', sort_order: 'UNKOWN' },
    },
  });
  await startWithGreenBeans(page, data);

  // The list renders after the header that startWithGreenBeans waits for.
  await expect
    .poll(() => greenBeanNames(page))
    .toEqual([GREEN_BEANS.ethiopia, GREEN_BEANS.brazil, GREEN_BEANS.kenya]);
  await expect(
    page.getByRole('button', { name: 'Sort green beans (active)' }),
  ).toBeVisible();
});
