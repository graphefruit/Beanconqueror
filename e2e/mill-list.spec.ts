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
  MILLS,
  millSubline,
  startWithMills,
} from './support/mills';
import { mainNavItem } from './support/navigation';

/**
 * The grinder page: the current grinders as two-line rows, the
 * archive as the last row while grinders are archived, and per grinder a
 * card that is one button and shows its values once opened.
 */

const subline = (page: Page, name: string) => millSubline(millCard(page, name));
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

  // Without a model the kind is not known: the brews only; the last use is
  // a value of the opened card.
  expect(await subline(page, MILLS.electric)).toEqual(['1 brew']);
  expect(await subline(page, MILLS.hand)).toEqual(['5 brews']);
  expect(await subline(page, MILLS.unused)).toEqual([]);

  // A card is one button; its name says the line below the name in words.
  await expect(millCardButton(page, MILLS.hand)).toHaveAccessibleName(
    new RegExp(`^${MILLS.hand} ?, 5 brews$`),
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
  await expect(bar.getByRole('button')).toHaveText(['Edit', 'Details', '']);
  expect(await facts(page, MILLS.hand)).toEqual([
    'Kind of scale: Free text',
    'Last grind setting: 14',
    'Last used: Feb 26',
  ]);
  // The bar is the last line of the card, below the values.
  const values = (await hand
    .getByText('Last grind setting', { exact: true })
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
  expect((await facts(page, MILLS.archived))[1]).toBe('Last grind setting: 18');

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

test('an empty list says that no grinder was added', async ({ page }) => {
  const data = createMillDataSet();
  await startWithMills(page, {
    ...data,
    MILL: data.MILL.filter((mill) => mill.finished),
    BREWS: [],
  });

  await expect(millCards(page)).toHaveCount(0);
  await expect(page.getByText('No grinder yet.')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Add the first grinder' }),
  ).toBeVisible();
  await archiveRow(page).click();
  await expect.poll(() => millNames(page)).toEqual([MILLS.archived]);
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
