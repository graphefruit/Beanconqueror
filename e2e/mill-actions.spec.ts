import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import {
  answerDeleteQuestion,
  dialogsClosed,
  NO_BEAN_FILTER,
} from './support/beans';
import { associatedBrewDays, dayHeadName } from './support/brew-list';
import { sheetEntryNames } from './support/list-cards';
import {
  archiveRow,
  createMillDataSet,
  millAction,
  millBarAction,
  millCardButton,
  millDetailPage,
  millNames,
  MILLS,
  openMillMenu,
  startWithMills,
  storedMill,
  storedMills,
} from './support/mills';
import { readStoredValue } from './support/stored-values';
import { toast } from './support/toast';
import { tallScreen } from './support/virtual-list';

/**
 * The buttons and the sheet "More actions" of a grinder card: details,
 * archiving and restoring with Undo, deleting with Undo, and before deleting
 * a grinder with brews the sheet that offers to archive it instead.
 */

async function menuEntries(page: Page, name: string): Promise<string[]> {
  await openMillMenu(page, name);
  const names = await sheetEntryNames(page);
  await page.keyboard.press('Escape');
  await dialogsClosed(page);
  return names;
}

/** A button of the toast showing `message`; an earlier toast may still be there. */
function toastButton(page: Page, message: string, name: 'Undo' | 'Close') {
  return page
    .locator('ion-toast')
    .filter({ hasText: message })
    .getByRole('button', { name, exact: true });
}

test('the sheet names the brews and offers archiving or restoring, deleting last', async ({
  page,
}) => {
  await startWithMills(page);

  expect(await menuEntries(page, MILLS.hand)).toEqual([
    'Details',
    'Edit',
    'Show brews, 5',
    'Merge grinders',
    'Archive',
    'Delete',
  ]);
  // Without brews there is nothing to show.
  expect(await menuEntries(page, MILLS.unused)).toEqual([
    'Details',
    'Edit',
    'Merge grinders',
    'Archive',
    'Delete',
  ]);
  await archiveRow(page).click();
  expect(await menuEntries(page, MILLS.archived)).toEqual([
    'Details',
    'Edit',
    'Show brews, 1',
    'Restore',
    'Delete',
  ]);
});

test('the sheet is a dialog named after the grinder, with its title focused, and gives the focus back to "…"', async ({
  page,
}) => {
  await startWithMills(page);
  await openMillMenu(page, MILLS.hand);

  await expect(page.getByRole('dialog', { name: MILLS.hand })).toBeVisible();
  // Ionic puts the content of a dialog into it through a slot, so locators
  // below the dialog find nothing; the page behind it is hidden, so locators
  // of the page find the sheet.
  await expect(
    page.getByRole('heading', { level: 1, name: MILLS.hand }),
  ).toBeFocused();
  await expect(
    page.getByRole('menuitem', { name: 'Delete', exact: true }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await dialogsClosed(page);
  await expect(
    page.getByRole('button', { name: `More actions for ${MILLS.hand}` }),
  ).toBeFocused();
});

test('a long press on a card opens the same sheet', async ({ page }) => {
  await startWithMills(page);

  // The sheet opens while the finger is still down and hides the card from
  // locators.
  const card = await millCardButton(page, MILLS.electric).elementHandle();
  await card!.dispatchEvent('touchstart');
  await page.clock.runFor(600);
  await card!.dispatchEvent('touchend');

  await expect(
    page.getByRole('dialog', { name: MILLS.electric }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await dialogsClosed(page);
  // Still closed: the press only opened the sheet.
  await expect(millCardButton(page, MILLS.electric)).toHaveAttribute(
    'aria-expanded',
    'false',
  );
});

test('"Details" in the bar opens the page of the grinder, and Back returns', async ({
  page,
}) => {
  await startWithMills(page);

  await millBarAction(page, MILLS.electric, 'Details');

  await expect(
    millDetailPage(page).getByRole('heading', {
      level: 2,
      name: MILLS.electric,
    }),
  ).toBeVisible();
  // The list stays in the stack below the detail, with its own Back.
  await page
    .getByRole('button', { name: 'Back' })
    .filter({ visible: true })
    .last()
    .click();
  await expect(page.getByRole('button', { name: 'Add grinder' })).toBeVisible();
});

test('archiving a grinder offers Undo, resets the filters and moves the focus on', async ({
  page,
}) => {
  const data = createMillDataSet();
  const hand = data.MILL.find((mill) => mill.name === MILLS.hand)!;
  const [settings] = data.SETTINGS;
  const favourites = { ...NO_BEAN_FILTER, favourite: true };
  await startWithMills(page, {
    ...data,
    SETTINGS: [
      {
        ...settings,
        bean_filter: {
          OPEN: favourites,
          ARCHIVED: favourites,
          FROZEN: favourites,
        },
      },
    ],
  });

  await millAction(page, MILLS.hand, 'Archive');

  await expect(toast(page, `“${MILLS.hand}” archived`)).toBeVisible();
  expect(await millNames(page)).toEqual([MILLS.electric, MILLS.unused]);
  await expect(millCardButton(page, MILLS.unused)).toBeFocused();
  await expect
    .poll(async () => (await storedMill(page, MILLS.hand))?.finished)
    .toBe(true);
  await expect
    .poll(async () => {
      const [after] =
        (await readStoredValue<
          { bean_filter: { OPEN: { favourite: boolean } } }[]
        >(page, 'SETTINGS')) ?? [];
      return after.bean_filter.OPEN.favourite;
    })
    .toBe(false);

  await toastButton(page, `“${MILLS.hand}” archived`, 'Undo').click();

  await expect
    .poll(() => millNames(page))
    .toEqual([MILLS.electric, MILLS.hand, MILLS.unused]);
  const stored = await storedMill(page, MILLS.hand);
  expect(stored?.finished).toBe(false);
  expect(stored?.config.uuid).toBe(hand.config.uuid);
});

test('restoring an archived grinder brings it back to the current ones', async ({
  page,
}) => {
  await startWithMills(page);
  await archiveRow(page).click();

  // Restoring is the main action of an archived card (V4 2d).
  await millBarAction(page, MILLS.archived, 'Restore');

  await expect(toast(page, `“${MILLS.archived}” restored`)).toBeVisible();
  // The archive is empty, so its row is gone and the current grinders show.
  await expect(archiveRow(page)).toHaveCount(0);
  await expect.poll(() => millNames(page)).toContain(MILLS.archived);
  await expect
    .poll(async () => (await storedMill(page, MILLS.archived))?.finished)
    .toBe(false);
});

test('a grinder without brews is deleted after the plain question once Undo is gone', async ({
  page,
}) => {
  const data = createMillDataSet();
  await startWithMills(page, data);
  const unused = data.MILL.find((mill) => mill.name === MILLS.unused)!;

  await millAction(page, MILLS.unused, 'Delete');
  await answerDeleteQuestion(page, MILLS.unused, 'No');
  await expect.poll(() => millNames(page)).toContain(MILLS.unused);

  await millAction(page, MILLS.unused, 'Delete');
  await answerDeleteQuestion(page, MILLS.unused, 'Yes');
  await expect(toast(page, `“${MILLS.unused}” deleted`)).toBeVisible();
  expect(await millNames(page)).toEqual([MILLS.electric, MILLS.hand]);
  // Nothing is deleted while Undo is offered.
  expect(await storedMills(page)).toEqual(data.MILL);

  await toastButton(page, `“${MILLS.unused}” deleted`, 'Close').click();

  await expect
    .poll(() => storedMills(page))
    .toEqual(data.MILL.filter((mill) => mill !== unused));
  expect((await readStoredValue<unknown[]>(page, 'BREWS')) ?? []).toHaveLength(
    data.BREWS.length,
  );
  await expect
    .poll(() => readStoredValue(page, 'DELETION_JOURNAL'))
    .toEqual([
      expect.objectContaining({ collection: 'MILL', uuid: unused.config.uuid }),
    ]);
});

test('Undo keeps a grinder that was to be deleted', async ({ page }) => {
  const data = createMillDataSet();
  await startWithMills(page, data);

  await millAction(page, MILLS.unused, 'Delete');
  await answerDeleteQuestion(page, MILLS.unused, 'Yes');
  await toastButton(page, `“${MILLS.unused}” deleted`, 'Undo').click();

  await expect.poll(() => millNames(page)).toContain(MILLS.unused);
  expect(await storedMills(page)).toEqual(data.MILL);
  expect(await readStoredValue(page, 'DELETION_JOURNAL')).toBeNull();
});

test('a grinder with brews is archived instead, or deleted with its brews', async ({
  page,
}) => {
  const data = createMillDataSet();
  await startWithMills(page, data);
  const hand = data.MILL.find((mill) => mill.name === MILLS.hand)!;
  const own = data.BREWS.filter((brew) => brew.mill === hand.config.uuid);
  expect(own).toHaveLength(5);

  await millAction(page, MILLS.hand, 'Delete');
  const sheet = page.getByRole('dialog', { name: 'Used in 5 brews' });
  await expect(sheet).toBeVisible();
  await expect(
    page.getByText('Deleting also removes these 5 brews.', { exact: false }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Archive instead' }).click();
  await expect(toast(page, `“${MILLS.hand}” archived`)).toBeVisible();
  await expect
    .poll(async () => (await storedMill(page, MILLS.hand))?.finished)
    .toBe(true);

  await archiveRow(page).click();
  await millAction(page, MILLS.hand, 'Delete');
  await expect(
    page.getByRole('dialog', { name: 'Used in 5 brews' }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Delete grinder and 5 brews' })
    .click();
  await expect(toast(page, `“${MILLS.hand}” deleted`)).toBeVisible();
  await toastButton(page, `“${MILLS.hand}” deleted`, 'Close').click();

  await expect
    .poll(async () => (await storedMill(page, MILLS.hand)) === undefined)
    .toBe(true);
  const brews =
    (await readStoredValue<{ mill: string }[]>(page, 'BREWS')) ?? [];
  expect(brews).toHaveLength(data.BREWS.length - own.length);
  expect(brews.some((brew) => brew.mill === hand.config.uuid)).toBe(false);
});

test('"Show brews" lists the brews of the grinder, newest first', async ({
  page,
}) => {
  await startWithMills(page);
  // All its brews at once: a list renders only those near the screen.
  await tallScreen(page);

  // The hidden comma before the count starts a word of its own.
  await millAction(page, MILLS.hand, /^Show brews ?, 5$/);

  await expect(page.getByRole('dialog', { name: 'Brews' })).toBeVisible();
  // Each brew was made on a day of its own: one head of the day per card.
  const dates = associatedBrewDays(page);
  await expect(dates).toHaveCount(5);
  for (const [i, date] of [
    '2026-02-26T09:00:00+01:00',
    '2026-02-25T09:00:00+01:00',
    '2026-02-24T09:00:00+01:00',
    '2026-02-23T09:00:00+01:00',
    '2026-01-15T09:00:00+01:00',
  ].entries()) {
    await expect(dates.nth(i)).toHaveAccessibleName(dayHeadName(date));
  }
});
