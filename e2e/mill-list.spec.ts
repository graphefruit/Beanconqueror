import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { expectScreenContract } from './support/a11y-contract';
import {
  archiveChip,
  createMillDataSet,
  millCard,
  millCardButton,
  millCards,
  millNames,
  MILLS,
  millValues,
  startWithMills,
} from './support/mills';

/**
 * The grinder page: the current grinders, the archive behind a chip
 * that is there only while grinders are archived, and per grinder a card that
 * is one button with always three values.
 */

const values = (page: Page, name: string) => millValues(millCard(page, name));

test('the grinder page lists the current grinders by name with three values', async ({
  page,
}) => {
  await startWithMills(page);

  // Sorted by the language: "Öl-Mühle" comes with the O.
  expect(await millNames(page)).toEqual([
    MILLS.electric,
    MILLS.hand,
    MILLS.unused,
  ]);
  await expectScreenContract(page, { heading: 'Grinders 3' });

  expect(await values(page, MILLS.electric)).toEqual(['1', 'Yesterday', '2.5']);
  expect(await values(page, MILLS.hand)).toEqual(['5', '26.02.2026', '14']);
  expect(await values(page, MILLS.unused)).toEqual(['0', '–', '–']);

  // A card is one button; its name says the values in words.
  await expect(millCardButton(page, MILLS.hand)).toHaveAccessibleName(
    new RegExp(
      `^${MILLS.hand} ?, Free text, 5 brews, last used 26\\.02\\.2026, last grind size 14$`,
    ),
  );
  await expect(millCardButton(page, MILLS.hand)).toHaveAttribute(
    'aria-expanded',
    'false',
  );
});

test('an opened card shows the bar, and one card is open at a time', async ({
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
  await expect(bar.getByRole('button')).toHaveText(['Edit', 'Details', 'More']);
  await expect(
    bar.getByRole('button', { name: `More actions for ${MILLS.hand}` }),
  ).toHaveAttribute('aria-haspopup', 'menu');

  await millCardButton(page, MILLS.electric).click();
  await expect(hand.getByRole('group', { name: 'Actions' })).toHaveCount(0);
  await expect(millCardButton(page, MILLS.hand)).toHaveAttribute(
    'aria-expanded',
    'false',
  );
});

test('the archive chip counts the archived grinders and shows them', async ({
  page,
}) => {
  await startWithMills(page);

  await expect(archiveChip(page)).toHaveAccessibleName('Archive 1');
  await expect(archiveChip(page)).toHaveAttribute('aria-pressed', 'false');
  await archiveChip(page).click();

  await expect(archiveChip(page)).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => millNames(page)).toEqual([MILLS.archived]);
  expect((await values(page, MILLS.archived))[0]).toBe('1');
  expect((await values(page, MILLS.archived))[2]).toBe('18');
  await expect(millCardButton(page, MILLS.archived)).toHaveAccessibleName(
    /, archived$/,
  );
});

test('the profile counts the current grinders', async ({ page }) => {
  await startWithMills(page);
  await page.getByRole('button', { name: 'Back', exact: true }).click();

  await expect(
    page.getByRole('button', { name: 'Grinders 3 grinders' }),
  ).toBeVisible();
});

test('with archived grinders not shown, there is no chip', async ({ page }) => {
  await startWithMills(page, createMillDataSet({ show_archived_mills: false }));

  await expect(millCards(page).first()).toBeVisible();
  await expect(archiveChip(page)).toHaveCount(0);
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
  await expect(
    page.getByText("You didn't add any grinders yet."),
  ).toBeVisible();
  await archiveChip(page).click();
  await expect.poll(() => millNames(page)).toEqual([MILLS.archived]);
});

test('from nine current grinders on, a search finds them by a word of the name', async ({
  page,
}) => {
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
