import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { expectNoAxeViolations } from './support/axe';
import { BEANS } from './support/bean-data';
import { BEAN_TEST_NOW } from './support/beans';
import { chooseInBrewSelect, openAddBrew } from './support/brew-form';
import {
  createBurrMillDataSet,
  millBarAction,
  millCardButton,
  millDetailPage,
  MILLS,
  openMillMenu,
  startWithMills,
} from './support/mills';
import { seedDatabase } from './support/seed';
import { liveAnnouncer, toast } from './support/toast';

/**
 * What a screen reader says on the grinder screens: the names of the card,
 * its bar and menu, the burrs and statistics of the detail, the chooser of the
 * brew form with its burrs and what it announces, and archiving with Undo.
 * Everything is found by role and name only.
 */

// The name of a card says the line below the name: the installed burrs and
// the brews; the last use is a value of the opened card.
// A browser may put a space before the first comma (list-row).
const HAND_CARD =
  /^Hand grinder ?, installed:\sSSP, 5\sbrews, Last grind size 40 clicks$/;

async function showDetail(page: Page): Promise<void> {
  await millBarAction(page, MILLS.hand, 'All details');
  await expect(
    millDetailPage(page).getByRole('heading', { level: 2, name: MILLS.hand }),
  ).toBeVisible();
}

test('a card is one button with the line below its name and its places in words, opening its values, a bar and a menu', async ({
  page,
}) => {
  await startWithMills(page, createBurrMillDataSet());

  const card = page.getByRole('button', { name: HAND_CARD });
  await expect(card).toHaveAttribute('aria-expanded', 'false');
  await expect(
    page.getByRole('button', {
      name: new RegExp(`^${MILLS.unused} ?$`),
    }),
  ).toBeVisible();

  await card.click();
  await expect(card).toHaveAttribute('aria-expanded', 'true');
  const bar = page.getByRole('group', { name: 'Actions' });
  for (const name of [
    'All details',
    'Edit',
    `More actions for ${MILLS.hand}`,
  ]) {
    await expect(bar.getByRole('button', { name, exact: true })).toBeVisible();
  }
  // What only the open card shows comes before the bar as text.
  await expect(page.getByText('Kind of scale', { exact: true })).toBeVisible();

  await openMillMenu(page, MILLS.hand);
  await expect(
    page.getByRole('menuitem', { name: /^Brews ?, 5$/ }),
  ).toBeVisible();
});

test('the detail names each burrs with its use, and each statistics row in the scale of the grinder', async ({
  page,
}) => {
  await startWithMills(page, createBurrMillDataSet());
  await showDetail(page);

  for (const name of [
    'Original, 3 brews, last 14, 0.1 kg ground, Edit',
    'SSP, installed, 2 brews, last 40, 0.1 kg ground, Edit',
    // Archived burrs say so in their name.
    'Old, archived, Edit',
  ]) {
    await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
  }

  // A heading per burrs, so a screen reader can jump between them: the installed ones are
  // open, and each says how many rows it folds.
  const fold = (name: string) =>
    page
      .getByRole('heading', { level: 3, name, exact: true })
      .getByRole('button');
  await expect(fold('SSP, 2 entries, installed')).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  const original = fold('Original, 1 entry');
  await expect(original).toHaveAttribute('aria-expanded', 'false');
  await original.click();
  await expectNoAxeViolations(page);
  await expect(
    page.getByRole('button', {
      name: `${BEANS.overused}, V60, burrs Original, 2 brews, last 14 clicks, 14 clicks, show brews`,
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', {
      name: /, burrs SSP, 1 brew, last 40 clicks, 40 clicks, best brew 4 of 5 stars at 40 clicks, show brews$/,
    }),
  ).toBeVisible();
});

test('the brew form offers a row per burrs and says what it prefilled', async ({
  page,
}) => {
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, createBurrMillDataSet());
  await page.goto('/');
  await openAddBrew(page);

  await chooseInBrewSelect(page, 'Grinder', `${MILLS.hand} – SSP`);
  await expect(liveAnnouncer(page)).toHaveText(
    new RegExp(
      `^${MILLS.hand}, SSP\\. Grind size prefilled: (40|38), last with this (bean|grinder)$`,
    ),
  );
  await expect(
    page.getByRole('textbox', { name: 'Grind Setting' }),
  ).toHaveValue(/^(40|38)$/);
});

test('archiving says so with Undo and moves the focus to the next card', async ({
  page,
}) => {
  await startWithMills(page, createBurrMillDataSet());
  await openMillMenu(page, MILLS.hand);
  await page.getByRole('menuitem', { name: 'Archive', exact: true }).click();

  await expect(toast(page, `“${MILLS.hand}” archived`)).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Undo', exact: true }),
  ).toBeVisible();
  await expect(millCardButton(page, MILLS.unused)).toBeFocused();
});
