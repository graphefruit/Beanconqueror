import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { expectScreenContract } from './support/a11y-contract';
import {
  createWaterDataSet,
  startWithWaters,
  waterArchiveRow,
  waterCard,
  waterCardButton,
  waterCards,
  waterFacts,
  waterNames,
  WATERS,
  waterSubline,
} from './support/waters';

/**
 * The water page in the list pattern of the equipment (V4 K3, V5 T1, T10,
 * 3.2): two-line rows without a picture, hardness, alkalinity and brews
 * below the name, the archive as the last row while waters are archived,
 * and a card that is one button and shows its values once opened.
 */

const subline = (page: Page, name: string) =>
  waterSubline(waterCard(page, name));

test('the water page lists the current waters by name with hardness, alkalinity and brews', async ({
  page,
}) => {
  await startWithWaters(page);

  // Sorted by the language: "Öko-Quelle" comes with the O.
  expect(await waterNames(page)).toEqual([
    WATERS.bottled,
    WATERS.spring,
    WATERS.tap,
  ]);
  await expectScreenContract(page, { heading: 'Water' });

  // A unit shared by hardness and alkalinity is named once, at the end, in
  // one part that does not leave "GH 65" without its unit on a line.
  expect(await subline(page, WATERS.bottled)).toEqual([
    'GH 65 · KH 45 mg/L',
    '3 brews',
  ]);
  expect(await subline(page, WATERS.tap)).toEqual([
    'GH 8.5 · KH 5 °dH',
    '1 brew',
  ]);
  // Without values and brews there is no line below the name.
  expect(await subline(page, WATERS.spring)).toEqual([]);
  // Every water has a tile (V5-12 b), hidden from screen readers: the
  // packing of its profile over the drawing of water, the drawing alone for
  // a custom water.
  const tiles = waterCards(page).locator('app-thumb');
  await expect(tiles).toHaveCount(3);
  expect(
    await tiles.evaluateAll((thumbs) =>
      thumbs.map((thumb) => [
        thumb.getAttribute('aria-hidden'),
        (thumb.querySelector('ion-icon') as unknown as { name: string }).name,
        thumb.querySelector(':scope > img')?.getAttribute('src') ?? null,
      ]),
    ),
  ).toEqual([
    [
      'true',
      'beanconqueror-water',
      'assets/custom-ion-icons/beanconqueror-pure-coffee-water.svg',
    ],
    ['true', 'beanconqueror-water', 'assets/img/empirical_water_spring.png'],
    ['true', 'beanconqueror-water', null],
  ]);

  // A card is one button; its name says the line below the name in words,
  // with a no-break space before each value.
  await expect(waterCardButton(page, WATERS.bottled)).toHaveAccessibleName(
    /^Bottled water ?, General\shardness\s65 milligrams per litre, Total\salkalinity\s45 milligrams per litre, 3 brews$/,
  );
  await expect(waterCardButton(page, WATERS.bottled)).toHaveAttribute(
    'aria-expanded',
    'false',
  );
});

test('an opened card shows Edit, Details and "…", then its values, and each card opens on its own', async ({
  page,
}) => {
  await startWithWaters(page);
  const tap = waterCard(page, WATERS.tap);

  await waterCardButton(page, WATERS.tap).click();

  await expect(waterCardButton(page, WATERS.tap)).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  const bar = tap.getByRole('group', { name: `Actions for ${WATERS.tap}` });
  await expect(bar.getByRole('button')).toHaveText(['Edit', 'Details', '']);
  await expect(
    bar.getByRole('button', { name: `More actions for ${WATERS.tap}` }),
  ).toHaveAttribute('aria-haspopup', 'dialog');
  expect(await waterFacts(tap)).toEqual([
    'Total dissolved solids: 150 ppm',
    'Calcium: 40 mg/L',
    'Magnesium: 12 mg/L',
    expect.stringMatching(/^Last used: \S/),
  ]);

  // A second card opens beside the first; tapping one closes only that one.
  await waterCardButton(page, WATERS.bottled).click();
  await expect(waterCardButton(page, WATERS.bottled)).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await expect(waterCardButton(page, WATERS.tap)).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await expect(bar).toBeVisible();

  await waterCardButton(page, WATERS.tap).click();
  await expect(waterCardButton(page, WATERS.tap)).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await expect(waterCardButton(page, WATERS.tap)).toBeFocused();
  await expect(bar).toHaveCount(0);
  await expect(waterCardButton(page, WATERS.bottled)).toHaveAttribute(
    'aria-expanded',
    'true',
  );
});

test('the archive row counts the archived waters, shows them and Back leaves them first', async ({
  page,
}) => {
  await startWithWaters(page);

  await expect(waterArchiveRow(page)).toHaveText('Archive · 1 water');
  await waterArchiveRow(page).click();

  await expect.poll(() => waterNames(page)).toEqual([WATERS.archived]);
  // The page is the archive: its title, no "+".
  await expect(
    page.getByRole('heading', { level: 1, name: 'Archive' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Add water', exact: true }),
  ).toHaveCount(0);
  await expect(waterCardButton(page, WATERS.archived)).toBeFocused();
  await expect(waterCardButton(page, WATERS.archived)).toHaveAccessibleName(
    /, 1 brew, archived$/,
  );

  // Back is named after where it goes: the current waters first.
  await page.getByRole('button', { name: 'Back to Water' }).click();
  await expect
    .poll(() => waterNames(page))
    .toEqual([WATERS.bottled, WATERS.spring, WATERS.tap]);
  await expect(waterArchiveRow(page)).toBeVisible();
});

test('the search finds archived waters, too, under their own head', async ({
  page,
}) => {
  await startWithWaters(page);
  const search = page.getByRole('searchbox', { name: 'Search waters' });

  await search.fill('zis');
  await expect.poll(() => waterNames(page)).toEqual([WATERS.archived]);
  await expect(
    page.getByRole('heading', { level: 2, name: 'In the archive, 1 water' }),
  ).toBeVisible();
  await expect(waterArchiveRow(page)).toHaveCount(0);

  await search.fill('xyz');
  await expect(page.getByText('No water matches “xyz”.')).toBeVisible();
});

test('without archived waters shown the list has no archive row', async ({
  page,
}) => {
  await startWithWaters(
    page,
    createWaterDataSet({ show_archived_waters: false }),
  );

  expect(await waterNames(page)).toEqual([
    WATERS.bottled,
    WATERS.spring,
    WATERS.tap,
  ]);
  await expect(waterArchiveRow(page)).toHaveCount(0);
});

test('an empty list says that no water was added and adds the first', async ({
  page,
}) => {
  const data = createWaterDataSet();
  await startWithWaters(page, { ...data, WATER: [] });

  await expect(waterCards(page)).toHaveCount(0);
  await expect(page.getByText('No water yet.')).toBeVisible();
  await expect(page.getByRole('searchbox')).toHaveCount(0);
  // V4 C7: the first water is added right from the empty list.
  await page.getByRole('button', { name: 'Add the first water' }).click();
  await expect(
    page.getByRole('heading', { name: 'New water', level: 1 }),
  ).toBeVisible();
});

test('the profile counts the current waters', async ({ page }) => {
  await startWithWaters(page);
  await page.getByRole('button', { name: 'Back to Profile' }).click();

  await expect(
    page.getByRole('button', { name: 'Water 3 waters', exact: true }),
  ).toBeVisible();
});
