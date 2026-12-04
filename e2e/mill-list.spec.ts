import { expect, test } from './fixtures';
import { expectScreenContract } from './support/a11y-contract';
import { beanCardValue, showTab } from './support/beans';
import { headingOutline } from './support/headings';
import {
  createMillDataSet,
  millCard,
  millCards,
  millNames,
  MILLS,
  millSegment,
  startWithMills,
} from './support/mills';

/**
 * Characterization of the grinder page as it works today: the tabs "Current" and "Archive", the
 * order of the cards and what a card shows about the use of its grinder.
 */

test('the grinder page lists the current grinders by name with their use', async ({
  page,
}) => {
  await startWithMills(page);

  await expect(millSegment(page, 'Current')).toHaveAttribute(
    'aria-selected',
    'true',
  );
  // Sorted by the language: "Öl-Mühle" comes with the O.
  expect(await millNames(page)).toEqual([
    MILLS.electric,
    MILLS.hand,
    MILLS.unused,
  ]);
  expect(
    (await headingOutline(page)).filter(({ level }) => level <= 2),
  ).toEqual(
    expect.arrayContaining([
      { level: 1, name: 'Grinders' },
      { level: 2, name: MILLS.electric },
      { level: 2, name: MILLS.hand },
      { level: 2, name: MILLS.unused },
    ]),
  );
  await expectScreenContract(page, {
    heading: 'Grinders',
    items: [MILLS.electric, MILLS.hand, MILLS.unused],
  });

  const values = (name: string) => {
    const card = millCard(page, name);
    return Promise.all(
      [
        'Brews',
        'Grams ground',
        'Beans consumed',
        'Last used',
        'Last grind setting',
        'Last bean',
      ].map(async (label) =>
        (await beanCardValue(card, label).innerText()).trim(),
      ),
    );
  };
  // The ground weight counts, not the weight of the beans put in (18.5 g).
  expect(await values(MILLS.electric)).toEqual([
    '1',
    '18',
    '1',
    '28.02.2026',
    '2.5 @ 800',
    'Alpha Filter',
  ]);
  expect(await values(MILLS.hand)).toEqual([
    '5',
    '153',
    '3',
    '26.02.2026',
    '14',
    'Alpha Filter',
  ]);
  expect(await values(MILLS.unused)).toEqual(['0', '0', '0', '-', '-', '-']);
  // The note keeps its line break; a grinder without a note has no notes field.
  await expect(
    beanCardValue(millCard(page, MILLS.electric), 'Notes'),
  ).toHaveText('Burrs changed\nin spring', { useInnerText: true });
  await expect(
    millCard(page, MILLS.hand).getByText('Notes', { exact: true }),
  ).toHaveCount(0);

  await showTab(millSegment(page, 'Archive'));
  expect(await millNames(page)).toEqual([MILLS.archived]);
  await expect(
    beanCardValue(millCard(page, MILLS.archived), 'Brews'),
  ).toHaveText('1');
  await expect(
    beanCardValue(millCard(page, MILLS.archived), 'Last bean'),
  ).toHaveText('Iota Archiv');
});

test('the profile counts the current grinders', async ({ page }) => {
  await startWithMills(page);
  await page.getByRole('button', { name: 'Back', exact: true }).click();

  await expect(
    page.getByRole('button', { name: 'Grinders 3 grinders' }),
  ).toBeVisible();
});

test('without archived grinders shown the page has no archive tab', async ({
  page,
}) => {
  await startWithMills(page, createMillDataSet({ show_archived_mills: false }));

  await expect(millSegment(page, 'Current')).toBeVisible();
  await expect(millSegment(page, 'Archive')).toHaveCount(0);
  expect(await millNames(page)).toEqual([
    MILLS.electric,
    MILLS.hand,
    MILLS.unused,
  ]);
});

test('an empty current tab says that no grinder was added', async ({
  page,
}) => {
  const data = createMillDataSet();
  await startWithMills(page, {
    ...data,
    MILL: data.MILL.filter((mill) => mill.finished),
    BREWS: [],
  });

  await expect(millCards(page)).toHaveCount(0);
  await expect(
    page.getByText("You didn't add any grinders yet."),
  ).toBeVisible();

  await showTab(millSegment(page, 'Archive'));
  expect(await millNames(page)).toEqual([MILLS.archived]);
});

test('an empty archive tab says that no grinder was archived', async ({
  page,
}) => {
  const data = createMillDataSet();
  await startWithMills(page, {
    ...data,
    MILL: data.MILL.filter((mill) => !mill.finished),
  });

  await showTab(millSegment(page, 'Archive'));
  await expect(millCards(page)).toHaveCount(0);
  await expect(page.getByText('No grinders archived yet.')).toBeVisible();
});
