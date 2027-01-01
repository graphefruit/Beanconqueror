import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { expectScreenContract } from './support/a11y-contract';
import {
  archiveRow,
  createMillDataSet,
  millCard,
  millCardButton,
  millCards,
  millFacts,
  millNames,
  millPlaces,
  MILLS,
  millSubline,
  startWithMills,
} from './support/mills';
import { mainNavItem } from './support/navigation';

/**
 * The grinder page: the current grinders as cards with brews and last grind
 * size at fixed places, the archive as the last row while grinders are
 * archived, and per grinder a card that is one button and shows more once
 * opened.
 */

const subline = (page: Page, name: string) => millSubline(millCard(page, name));
const places = (page: Page, name: string) => millPlaces(millCard(page, name));
const facts = (page: Page, name: string) => millFacts(millCard(page, name));

test('the grinder page lists the current grinders by name with their last use', async ({
  page,
}) => {
  await startWithMills(page);

  // Sorted by the language: "Öl-Mühle" comes with the O.
  expect(await millNames(page)).toEqual([
    MILLS.electric,
    MILLS.hand,
    MILLS.unused,
  ]);
  await expectScreenContract(page, { heading: 'Grinders' });

  // Without a model the kind is not known: no line below the name.
  expect(await subline(page, MILLS.hand)).toEqual([]);
  expect(await places(page, MILLS.electric)).toEqual(['Brew: 1', 'Grind: 2.5']);
  expect(await places(page, MILLS.hand)).toEqual(['Brews: 5', 'Grind: 14']);
  expect(await places(page, MILLS.unused)).toEqual([]);

  // A card is one button; its name says its places in words.
  await expect(millCardButton(page, MILLS.hand)).toHaveAccessibleName(
    new RegExp(`^${MILLS.hand} ?, 5 brews, Last grind size 14$`),
  );
  await expect(millCardButton(page, MILLS.hand)).toHaveAttribute(
    'aria-expanded',
    'false',
  );
});

test('an opened card shows the bar, and each card opens on its own', async ({
  page,
}) => {
  await startWithMills(page);
  const hand = millCard(page, MILLS.hand);

  await millCardButton(page, MILLS.hand).click();

  await expect(millCardButton(page, MILLS.hand)).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  const bar = hand.getByRole('group', {
    name: `Actions for ${MILLS.hand}`,
  });
  await expect(bar.getByRole('button')).toHaveText(['All details', 'Edit', '']);
  expect(await facts(page, MILLS.hand)).toEqual([
    'Kind of scale: Free text',
    'Last used: Feb 26',
    expect.stringMatching(/^Last used with: \S/),
  ]);
  // The bar is the last line of the card, below the values.
  const values = (await hand
    .getByText('Last used with', { exact: true })
    .boundingBox())!;
  expect((await bar.boundingBox())!.y).toBeGreaterThan(
    values.y + values.height,
  );
  await expect(
    bar.getByRole('button', { name: `More actions for ${MILLS.hand}` }),
  ).toHaveAttribute('aria-haspopup', 'dialog');

  // A second card opens beside the first; tapping one closes only that one.
  await millCardButton(page, MILLS.electric).click();
  await expect(millCardButton(page, MILLS.electric)).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await expect(millCardButton(page, MILLS.hand)).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await expect(bar).toBeVisible();
  // The speed of the brew with the last grind size.
  expect(await facts(page, MILLS.electric)).toContain('Speed: 800 rpm');
  await expectScreenContract(page, { heading: 'Grinders' });

  await millCardButton(page, MILLS.hand).click();
  await expect(millCardButton(page, MILLS.hand)).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await expect(millCardButton(page, MILLS.hand)).toBeFocused();
  await expect(bar).toHaveCount(0);
  await expect(millCardButton(page, MILLS.electric)).toHaveAttribute(
    'aria-expanded',
    'true',
  );
});

test('the archive row counts the archived grinders, shows them and Back leaves them first', async ({
  page,
}) => {
  await startWithMills(page);

  // Its pieces, the dot between them.
  await expect(
    archiveRow(page).getByText('Archive', { exact: true }),
  ).toBeVisible();
  await expect(
    archiveRow(page).getByText('1 grinder', { exact: true }),
  ).toBeVisible();
  await archiveRow(page).click();

  await expect.poll(() => millNames(page)).toEqual([MILLS.archived]);
  await expect(
    page.getByRole('button', { name: /^Sort and filter, .*, 1 filter set$/ }),
  ).toHaveCount(1);
  // A state of the same list: its title, the chip "Archive ×", no head of
  // its own, and the "+".
  await expect(
    page.getByRole('heading', { level: 1, name: 'Grinders' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Archive, remove filter' }),
  ).toBeVisible();
  await expect(
    page.getByRole('paragraph').filter({ hasText: '1 of 4 grinders' }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { level: 2 })).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Add grinder', exact: true }),
  ).toBeVisible();
  await expect(millCardButton(page, MILLS.archived)).toBeFocused();
  await expect(millCardButton(page, MILLS.archived)).toHaveAccessibleName(
    /, archived$/,
  );
  await millCardButton(page, MILLS.archived).click();
  // The values show with the next rendering after the tap.
  await expect
    .poll(async () => (await facts(page, MILLS.archived))[0])
    .toMatch(/^Kind of scale: /);
  expect(await places(page, MILLS.archived)).toContain('Grind: 18');

  // Back is named after where it goes: the current grinders first.
  await page.getByRole('button', { name: 'Back to Grinders' }).click();
  await expect
    .poll(() => millNames(page))
    .toEqual([MILLS.electric, MILLS.hand, MILLS.unused]);
  await expect(archiveRow(page)).toBeVisible();
});

test('a tap on the tab Profile leaves the archive for the profile', async ({
  page,
}) => {
  await startWithMills(page);
  await archiveRow(page).click();
  await expect.poll(() => millNames(page)).toEqual([MILLS.archived]);

  await mainNavItem(page, 'Profile').click();

  await expect(
    page.getByRole('button', { name: 'Grinders 3 grinders' }),
  ).toBeVisible();
});

test('the profile counts the current grinders', async ({ page }) => {
  await startWithMills(page);
  await page.getByRole('button', { name: 'Back to Profile' }).click();

  await expect(
    page.getByRole('button', { name: 'Grinders 3 grinders' }),
  ).toBeVisible();
});

test('with archived grinders not shown, there is no archive row', async ({
  page,
}) => {
  await startWithMills(page, createMillDataSet({ show_archived_mills: false }));

  await expect(millCards(page).first()).toBeVisible();
  await expect(archiveRow(page)).toHaveCount(0);
  expect(await millNames(page)).toEqual([
    MILLS.electric,
    MILLS.hand,
    MILLS.unused,
  ]);
});

test('a list of archived grinders only says so and leads to the archive', async ({
  page,
}) => {
  const data = createMillDataSet();
  await startWithMills(page, {
    ...data,
    MILL: data.MILL.filter((mill) => mill.finished),
    BREWS: [],
  });

  await expect(millCards(page)).toHaveCount(0);
  await expect(page.getByText('No grinder yet.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add grinder' })).toBeVisible();
  await expectScreenContract(page, { heading: 'Grinders' });
  // The card leads there, not the row below the list.
  await expect(archiveRow(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Show archive' }).click();
  await expect.poll(() => millNames(page)).toEqual([MILLS.archived]);
  await expect(millCardButton(page, MILLS.archived)).toBeFocused();
});

test('an archived grinder is restored by the key of its card', async ({
  page,
}) => {
  await startWithMills(page);
  await archiveRow(page).click();
  await millCardButton(page, MILLS.archived).click();
  await millCard(page, MILLS.archived)
    .getByRole('button', { name: 'Restore', exact: true })
    .click();

  // The archive is empty: the current grinders show.
  await expect.poll(() => millNames(page)).toContain(MILLS.hand);
  expect(await millNames(page)).toContain(MILLS.archived);
});

test('the search finds grinders by a word of the name', async ({ page }) => {
  const data = createMillDataSet();
  const [template] = data.MILL;
  const more = [
    'Mahlkönig EK43',
    'Niche Zero',
    'Comandante C40',
    'Kinu M47',
    'Lagom P64',
    'Timemore C2',
  ].map((name, i) => ({
    ...template,
    name,
    config: { ...template.config, uuid: `extra-${i}` },
  }));
  await startWithMills(page, { ...data, MILL: [...data.MILL, ...more] });

  const search = page.getByRole('searchbox', { name: 'Search grinders' });
  await search.fill('mahlkoenig');
  await expect.poll(() => millNames(page)).toEqual(['Mahlkönig EK43']);
  await search.fill('xyz');
  await expect(page.getByText('No grinder matches “xyz”.')).toBeVisible();
});

test('the search finds archived grinders, too, under their own head', async ({
  page,
}) => {
  await startWithMills(page);
  const search = page.getByRole('searchbox', { name: 'Search grinders' });

  await search.fill('zass');
  await expect.poll(() => millNames(page)).toEqual([MILLS.archived]);
  await expect(
    page.getByRole('heading', { level: 2, name: 'In the archive, 1 grinder' }),
  ).toBeVisible();
  await expect(archiveRow(page)).toHaveCount(0);

  await search.fill('');
  await expect(archiveRow(page)).toBeVisible();
});

test('a search of the archive that finds nothing says so below its title', async ({
  page,
}) => {
  await startWithMills(page);
  await archiveRow(page).click();
  await expect.poll(() => millNames(page)).toEqual([MILLS.archived]);

  await page.getByRole('searchbox', { name: 'Search grinders' }).fill('xyz');

  const title = page.getByRole('heading', { level: 1, name: 'Grinders' });
  const none = page.getByText('No grinder matches “xyz”.');
  await expect(none).toBeVisible();
  expect((await none.boundingBox())!.y).toBeGreaterThan(
    (await title.boundingBox())!.y,
  );
});
