import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { expectScreenContract } from './support/a11y-contract';
import { openSettings, settingSwitch } from './support/settings';
import {
  createWaterDataSet,
  openWaterCard,
  openWaterPage,
  startWithWaters,
  storedWater,
  waterArchiveRow,
  waterCard,
  waterCardButton,
  waterCards,
  waterFacts,
  waterNames,
  waterPlaces,
  WATERS,
  waterSubline,
} from './support/waters';

/**
 * The water page in the list pattern of the equipment: cards with the brews below the name,
 * hardness and alkalinity at fixed places, the archive as the last row while waters are archived,
 * and a card that is one button and shows its values once opened.
 */

const subline = (page: Page, name: string) =>
  waterSubline(waterCard(page, name));

const places = (page: Page, name: string) => waterPlaces(waterCard(page, name));

test('the water page lists the current waters used last first with hardness, alkalinity and brews', async ({
  page,
}) => {
  await startWithWaters(page);

  // Used last first; the unused one last.
  await expect
    .poll(() => waterNames(page))
    .toEqual([WATERS.tap, WATERS.bottled, WATERS.spring]);
  await expect(
    page.getByRole('button', {
      name: 'Sort and filter, sorted by Last used, Newest first',
    }),
  ).toBeVisible();
  await expectScreenContract(page, { heading: 'Water' });

  expect(await subline(page, WATERS.bottled)).toEqual(['3 brews']);
  expect(await places(page, WATERS.bottled)).toEqual([
    'GH: 65 mg/L',
    'KH: 45 mg/L',
  ]);
  expect(await subline(page, WATERS.tap)).toEqual(['1 brew']);
  expect(await places(page, WATERS.tap)).toEqual(['GH: 8.5 °dH', 'KH: 5 °dH']);
  // Without values and brews there is nothing below the name.
  expect(await subline(page, WATERS.spring)).toEqual([]);
  expect(await places(page, WATERS.spring)).toEqual([]);
  // Every water has a tile, hidden from screen readers: the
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
    ['true', 'beanconqueror-nodo-droplet', null],
    [
      'true',
      'beanconqueror-nodo-droplet',
      'assets/img/water-presets/pure-coffee-water.png',
    ],
    [
      'true',
      'beanconqueror-nodo-droplet',
      'assets/img/water-presets/empirical-water-spring.png',
    ],
  ]);

  // A card is one button; its name says the line below the name in words,
  // with a no-break space before each value.
  await expect(waterCardButton(page, WATERS.bottled)).toHaveAccessibleName(
    /^Bottled water ?, 3 brews, General\shardness\s65 milligrams per litre, Total\salkalinity\s45 milligrams per litre$/,
  );
  await expect(waterCardButton(page, WATERS.bottled)).toHaveAttribute(
    'aria-expanded',
    'false',
  );
});

test('an opened card shows its values, a row to all details, Edit and "…", and each card opens on its own', async ({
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
  await expect(bar.getByRole('button')).toHaveText(['All details', 'Edit', '']);
  await expect(
    bar.getByRole('button', { name: `More actions for ${WATERS.tap}` }),
  ).toHaveAttribute('aria-haspopup', 'dialog');
  expect(await waterFacts(tap)).toEqual([
    'Total dissolved solids: 150 ppm',
    'Calcium: 40 mg/L',
    'Magnesium: 12 mg/L',
    'Sodium: 6 mg/L',
    'Potassium: 2 mg/L',
    'Chloride: 20 mg/L',
    'Sulfate: 30 mg/L',
    expect.stringMatching(/^Last used: \S/),
  ]);
  await expectScreenContract(page, { heading: 'Water' });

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

  // Its pieces, the dot between them.
  await expect(
    waterArchiveRow(page).getByText('Archive', { exact: true }),
  ).toBeVisible();
  await expect(
    waterArchiveRow(page).getByText('1 water', { exact: true }),
  ).toBeVisible();
  await waterArchiveRow(page).click();

  await expect.poll(() => waterNames(page)).toEqual([WATERS.archived]);
  await expect(
    page.getByRole('button', { name: /^Sort and filter, .*, 1 filter set$/ }),
  ).toHaveCount(1);
  // A state of the same list: its title, the chip "Archive ×" and the "+",
  // which adds a current water.
  await expect(
    page.getByRole('heading', { level: 1, name: 'Water' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Archive, remove filter' }),
  ).toBeVisible();
  await expect(
    page.getByRole('paragraph').filter({ hasText: '1 of 4 waters' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Add water', exact: true }),
  ).toBeVisible();
  await expect(waterCardButton(page, WATERS.archived)).toBeFocused();
  await expect(waterCardButton(page, WATERS.archived)).toHaveAccessibleName(
    /, 1 brew, (.*, )?archived$/,
  );

  // Back is named after where it goes: the current waters first.
  await page.getByRole('button', { name: 'Back to Water' }).click();
  await expect
    .poll(() => waterNames(page))
    .toEqual([WATERS.tap, WATERS.bottled, WATERS.spring]);
  // The focus lands on the way back to the archive.
  await expect(waterArchiveRow(page)).toBeFocused();

  // The chip leaves the archive, too.
  await waterArchiveRow(page).click();
  await page.getByRole('button', { name: 'Archive, remove filter' }).click();
  await expect
    .poll(() => waterNames(page))
    .toEqual([WATERS.tap, WATERS.bottled, WATERS.spring]);
});

test('an archived water is restored from the bar of its card', async ({
  page,
}) => {
  await startWithWaters(page);
  await waterArchiveRow(page).click();
  await openWaterCard(page, WATERS.archived);

  const card = waterCard(page, WATERS.archived);
  await card.getByRole('button', { name: 'Restore', exact: true }).click();

  await expect
    .poll(async () => (await storedWater(page, WATERS.archived))?.finished)
    .toBe(false);
  // The archive is empty: the current waters show.
  await expect.poll(() => waterNames(page)).toContain(WATERS.archived);
  await expect(waterArchiveRow(page)).toHaveCount(0);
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

  await expect
    .poll(() => waterNames(page))
    .toEqual([WATERS.tap, WATERS.bottled, WATERS.spring]);
  await expect(waterArchiveRow(page)).toHaveCount(0);
});

test('the switch in the settings hides the archive of the waters and brings it back', async ({
  page,
}) => {
  await startWithWaters(page);
  await expect(waterArchiveRow(page)).toBeVisible();
  const archived = settingSwitch(page, 'Show archived waters');

  await openSettings(page, 'General');
  await archived.click();
  await expect(archived).not.toBeChecked();
  await openWaterPage(page);
  await expect(waterCards(page)).toHaveCount(3);
  await expect(waterArchiveRow(page)).toHaveCount(0);

  await openSettings(page, 'General');
  await archived.click();
  await expect(archived).toBeChecked();
  await openWaterPage(page);
  await expect(waterArchiveRow(page)).toBeVisible();
});

test('an empty list says that no water was added and adds the first', async ({
  page,
}) => {
  const data = createWaterDataSet();
  await startWithWaters(page, { ...data, WATER: [] });

  await expect(waterCards(page)).toHaveCount(0);
  await expect(page.getByText('No water yet.')).toBeVisible();
  await expect(page.getByRole('searchbox')).toHaveCount(0);
  // The first water is added right from the empty list.
  await page.getByRole('button', { name: 'Add water' }).click();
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

/**
 * Where the text of an element is cut: by the viewport, by an ancestor that
 * hides its overflow (also inside a shadow root, as in ion-title) or by
 * covering `other`. Empty when all of it shows.
 */
async function cutText(heading: Locator, other: Locator): Promise<string[]> {
  return heading.evaluate(
    (element, rival) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const text = range.getBoundingClientRect();
      const cuts: string[] = [];
      const outside = (box: DOMRect) =>
        text.left < box.left - 1 ||
        text.right > box.right + 1 ||
        text.top < box.top - 1 ||
        text.bottom > box.bottom + 1;
      if (text.left < -1 || text.right > window.innerWidth + 1) {
        cuts.push('viewport');
      }
      let node: Element | null = element;
      while (node) {
        const next: Element | null =
          node.assignedSlot ??
          node.parentElement ??
          ((node.getRootNode() as ShadowRoot).host || null);
        if (next && getComputedStyle(next).overflowX !== 'visible') {
          if (outside(next.getBoundingClientRect())) {
            cuts.push(next.className || next.tagName);
          }
        }
        node = next;
      }
      const box = rival!.getBoundingClientRect();
      const apart =
        text.right <= box.left + 1 ||
        text.left >= box.right - 1 ||
        text.bottom <= box.top + 1 ||
        text.top >= box.bottom - 1;
      if (!apart) {
        cuts.push('covered');
      }
      return cuts;
    },
    await other.elementHandle(),
  );
}

for (const width of [320, 390]) {
  test.describe(`with the largest text ${width} wide`, () => {
    test.use({ textSize: '200%', viewport: { width, height: 700 } });

    test('the sheet "Sort and filter" shows its whole title and Reset', async ({
      page,
    }) => {
      await startWithWaters(page);
      await page.getByRole('button', { name: /^Sort and filter/ }).click();
      const title = page.getByRole('heading', {
        level: 1,
        name: 'Sort and filter',
      });
      const reset = page.getByRole('button', { name: 'Reset', exact: true });
      await expect(title).toBeVisible();
      await page.getByRole('checkbox').first().click();
      await expect(reset).toBeVisible();

      await expect.poll(() => cutText(title, reset)).toEqual([]);
      const button = (await reset.boundingBox())!;
      expect(button.x + button.width).toBeLessThanOrEqual(width);
      expect(Math.round(button.height)).toBeGreaterThanOrEqual(44);
    });
  });
}
