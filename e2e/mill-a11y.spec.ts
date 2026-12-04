import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { BEANS } from './support/bean-data';
import { BEAN_TEST_NOW } from './support/beans';
import { chooseInBrewSelect, openAddBrew } from './support/brew-form';
import {
  createBurrMillDataSet,
  millBarAction,
  millCardButton,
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

// The hidden spoken part of a card starts a word of its own: "Name , …".
const HAND_CARD =
  /^Hand grinder ?, installed SSP, Number, 5 brews, last used 26\.02\.2026, last grind size 40$/;

async function showDetail(page: Page): Promise<void> {
  await millBarAction(page, MILLS.hand, 'Details');
  await expect(
    page.getByRole('heading', { level: 1, name: MILLS.hand }),
  ).toBeVisible();
}

test('a card is one button with the values in words, opening a bar and a menu', async ({
  page,
}) => {
  await startWithMills(page, createBurrMillDataSet());

  const card = page.getByRole('button', { name: HAND_CARD });
  await expect(card).toHaveAttribute('aria-expanded', 'false');
  await expect(
    page.getByRole('button', {
      name: new RegExp(`^${MILLS.unused} ?, Free text, 0 brews$`),
    }),
  ).toBeVisible();

  await card.click();
  await expect(card).toHaveAttribute('aria-expanded', 'true');
  const bar = page.getByRole('group', { name: 'Actions' });
  for (const name of ['Edit', 'Details', `More actions for ${MILLS.hand}`]) {
    await expect(bar.getByRole('button', { name, exact: true })).toBeVisible();
  }

  await openMillMenu(page, MILLS.hand);
  await expect(
    page.getByRole('menuitem', { name: 'Show brews · 5', exact: true }),
  ).toBeVisible();
});

test('the detail names each burrs with scale and use, and each statistics row in its own scale', async ({
  page,
}) => {
  await startWithMills(page, createBurrMillDataSet());
  await showDetail(page);

  for (const name of [
    'Original, Clicks 0 to 40, 3 brews, last 14, 0.1 kg ground, Edit',
    'SSP, installed, Number 0 to 90, 2 brews, last 40, 0.1 kg ground, Edit',
    // Archived burrs say so in their name.
    'Old, archived, Clicks 0 to 40, 0 brews, 0.0 kg ground, Edit',
  ]) {
    await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
  }

  // A heading per burrs, so a screen reader can jump between them.
  for (const name of ['Original', 'SSP']) {
    await expect(
      page.getByRole('heading', { level: 3, name, exact: true }),
    ).toBeVisible();
  }
  await expect(
    page.getByRole('button', {
      name: `${BEANS.overused}, V60, burrs Original, 2 brews, 14 clicks, mostly 14 clicks, show brews`,
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', {
      name: /, burrs SSP, 1 brew, 40, mostly 40, best brew 4 of 5 stars at 40, show brews$/,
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
  browserName,
}) => {
  test.fixme(
    browserName === 'webkit',
    'WebKit: after archiving from the menu the next card is not the active element; to be checked with VoiceOver on the iPad',
  );
  await startWithMills(page, createBurrMillDataSet());
  await openMillMenu(page, MILLS.hand);
  await page.getByRole('menuitem', { name: 'Archive', exact: true }).click();

  await expect(toast(page, `“${MILLS.hand}” archived`)).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Undo', exact: true }),
  ).toBeVisible();
  await expect(millCardButton(page, MILLS.unused)).toBeFocused();
});
