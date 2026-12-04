import { expect, test } from './fixtures';
import { expectScreenContract } from './support/a11y-contract';
import { beanCardValue, showTab } from './support/beans';
import { headingOutline } from './support/headings';
import {
  createWaterDataSet,
  startWithWaters,
  waterCard,
  waterCards,
  waterNames,
  WATERS,
  waterSegment,
} from './support/waters';

/**
 * Characterization of the water page as it works today: the tabs "Current" and "Archive", the
 * order of the cards and what a card shows about the use of its water.
 */

test('the water page lists the current waters by name with their use', async ({
  page,
}) => {
  await startWithWaters(page);

  await expect(waterSegment(page, 'Current')).toHaveAttribute(
    'aria-selected',
    'true',
  );
  // Sorted by the language: "Öko-Quelle" comes with the O.
  expect(await waterNames(page)).toEqual([
    WATERS.bottled,
    WATERS.spring,
    WATERS.tap,
  ]);
  expect(
    (await headingOutline(page)).filter(({ level }) => level <= 2),
  ).toEqual(
    expect.arrayContaining([
      { level: 1, name: 'Water' },
      { level: 2, name: WATERS.bottled },
      { level: 2, name: WATERS.spring },
      { level: 2, name: WATERS.tap },
    ]),
  );
  await expectScreenContract(page, {
    heading: 'Water',
    items: [WATERS.bottled, WATERS.spring, WATERS.tap],
  });

  const values = (name: string) => {
    const card = waterCard(page, name);
    return Promise.all(
      ['Times used', 'Used quantity'].map(async (label) =>
        (await beanCardValue(card, label).innerText()).trim(),
      ),
    );
  };
  // The beverage quantity counts instead of the water put in (400 g).
  expect(await values(WATERS.bottled)).toEqual(['3', '1,180.25']);
  expect(await values(WATERS.tap)).toEqual(['1', '250']);
  expect(await values(WATERS.spring)).toEqual(['0', '0']);

  // A recipe shows its icon or picture; a custom water shows none.
  await expect(
    waterCard(page, WATERS.bottled).locator('ion-icon.full-sized-icon'),
  ).toHaveAttribute('name', 'beanconqueror-pure-coffee-water');
  await expect(
    waterCard(page, WATERS.spring).locator('img.empirical-water'),
  ).toHaveAttribute('src', 'assets/img/empirical_water_spring.png');
  await expect(
    waterCard(page, WATERS.tap).locator(
      'ion-icon.full-sized-icon, img.empirical-water',
    ),
  ).toHaveCount(0);

  await showTab(waterSegment(page, 'Archive'));
  expect(await waterNames(page)).toEqual([WATERS.archived]);
  await expect(
    beanCardValue(waterCard(page, WATERS.archived), 'Times used'),
  ).toHaveText('1');
});

test('the profile counts the current waters', async ({ page }) => {
  await startWithWaters(page);
  await page.getByRole('button', { name: 'Back', exact: true }).click();

  await expect(
    page.getByRole('button', { name: 'Water 3 waters', exact: true }),
  ).toBeVisible();
});

test('without archived waters shown the page has no archive tab', async ({
  page,
}) => {
  await startWithWaters(
    page,
    createWaterDataSet({ show_archived_waters: false }),
  );

  await expect(waterSegment(page, 'Current')).toBeVisible();
  await expect(waterSegment(page, 'Archive')).toHaveCount(0);
  expect(await waterNames(page)).toEqual([
    WATERS.bottled,
    WATERS.spring,
    WATERS.tap,
  ]);
});

test('known gap: the archive tab shows waters only while archived beans are shown', async ({
  page,
}) => {
  const data = createWaterDataSet();
  data.SETTINGS[0].show_archived_beans = false;
  await startWithWaters(page, data);

  await showTab(waterSegment(page, 'Archive'));
  await expect(waterCards(page)).toHaveCount(0);
  await expect(page.getByText("You didn't archive any water yet")).toHaveCount(
    0,
  );
});

test('an empty current tab says that no water was added', async ({ page }) => {
  const data = createWaterDataSet();
  await startWithWaters(page, {
    ...data,
    WATER: data.WATER.filter((water) => water.finished),
  });

  await expect(waterCards(page)).toHaveCount(0);
  await expect(page.getByText("You didn't add any water yet")).toBeVisible();

  await showTab(waterSegment(page, 'Archive'));
  expect(await waterNames(page)).toEqual([WATERS.archived]);
});

test('an empty archive tab says that no water was archived', async ({
  page,
}) => {
  const data = createWaterDataSet();
  await startWithWaters(page, {
    ...data,
    WATER: data.WATER.filter((water) => !water.finished),
  });

  await showTab(waterSegment(page, 'Archive'));
  await expect(waterCards(page)).toHaveCount(0);
  await expect(
    page.getByText("You didn't archive any water yet"),
  ).toBeVisible();
});
