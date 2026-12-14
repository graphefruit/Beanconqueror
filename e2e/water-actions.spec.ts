import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { answerDeleteQuestion, dialogsClosed } from './support/beans';
import { sheetEntryNames } from './support/list-cards';
import { localDateTime } from './support/local-time';
import { readStoredValue } from './support/stored-values';
import type { SyntheticBrew } from './support/synthetic-data';
import { toast } from './support/toast';
import {
  createWaterDataSet,
  openWaterMenu,
  startWithWaters,
  storedWater,
  storedWaters,
  waterAction,
  waterArchiveRow,
  waterCardButton,
  waterNames,
  WATERS,
} from './support/waters';

/**
 * The sheet "More actions" of a water card (V5 T2): details, editing, the
 * brews, duplicating, archiving and restoring with Undo, deleting a water
 * without brews after the plain question with Undo, and before deleting one with brews the
 * sheet that offers to archive it instead (Brain 2: the brews stay).
 */

async function menuEntries(page: Page, name: string): Promise<string[]> {
  await openWaterMenu(page, name);
  const names = await sheetEntryNames(page);
  await page.keyboard.press('Escape');
  await dialogsClosed(page);
  return names;
}

async function storedBrews(page: Page): Promise<SyntheticBrew[]> {
  return (await readStoredValue<SyntheticBrew[]>(page, 'BREWS')) ?? [];
}

/** A button of the toast showing `message`; an earlier toast may still be there. */
function toastButton(page: Page, message: string, name: 'Undo' | 'Close') {
  return page
    .locator('ion-toast')
    .filter({ hasText: message })
    .getByRole('button', { name, exact: true });
}

test('the sheet names the brews and offers duplicating, archiving or restoring, deleting last', async ({
  page,
}) => {
  await startWithWaters(page);

  expect(await menuEntries(page, WATERS.bottled)).toEqual([
    'Details',
    'Edit',
    'Show brews, 3',
    'Duplicate',
    'Archive',
    'Delete',
  ]);
  // Without brews there is nothing to show.
  expect(await menuEntries(page, WATERS.spring)).toEqual([
    'Details',
    'Edit',
    'Duplicate',
    'Archive',
    'Delete',
  ]);
  await waterArchiveRow(page).click();
  expect(await menuEntries(page, WATERS.archived)).toEqual([
    'Details',
    'Edit',
    'Show brews, 1',
    'Duplicate',
    'Restore',
    'Delete',
  ]);
});

test('the sheet is a dialog named after the water, and a long press opens it, too', async ({
  page,
}) => {
  await startWithWaters(page);
  await openWaterMenu(page, WATERS.tap);

  await expect(page.getByRole('dialog', { name: WATERS.tap })).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 1, name: WATERS.tap }),
  ).toBeFocused();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await dialogsClosed(page);
  await expect(
    page.getByRole('button', { name: `More actions for ${WATERS.tap}` }),
  ).toBeFocused();

  // The sheet opens while the finger is still down, which stays down until
  // the sheet is up and its backdrop takes taps. A phone then sends a click
  // where the finger is lifted, here the backdrop; it must not close the sheet.
  const card = await waterCardButton(page, WATERS.spring).elementHandle();
  await card!.dispatchEvent('touchstart');
  await page.clock.runFor(600);
  await expect(page.getByRole('dialog', { name: WATERS.spring })).toBeVisible();
  await expect
    .poll(async () => {
      await page.clock.runFor(100);
      return page.evaluate(
        () =>
          getComputedStyle(
            document
              .querySelector('ion-modal')!
              .shadowRoot!.querySelector('ion-backdrop')!,
          ).pointerEvents,
      );
    })
    .toBe('auto');
  await card!.dispatchEvent('touchend');
  // That click comes without a pointerdown of its own. Ionic lets the page
  // scroll again as soon as a sheet starts to close.
  const closing = await page.evaluate(() => {
    document
      .querySelector('ion-modal')!
      .shadowRoot!.querySelector('ion-backdrop')!
      .dispatchEvent(
        new MouseEvent('click', {
          bubbles: true,
          cancelable: true,
          composed: true,
        }),
      );
    return !document.body.classList.contains('backdrop-no-scroll');
  });
  expect(closing).toBe(false);
  await page.clock.runFor(400);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await dialogsClosed(page);
  await expect(waterCardButton(page, WATERS.spring)).toHaveAttribute(
    'aria-expanded',
    'false',
  );
});

test('archiving a water offers Undo, resets the brew filter and moves the focus on', async ({
  page,
}) => {
  const data = createWaterDataSet();
  const bottled = data.WATER.find((water) => water.name === WATERS.bottled)!;
  const filtered = {
    mill: [],
    bean: [],
    method_of_preparation: [],
    method_of_preparation_tools: [],
    water: [bottled.config.uuid],
    favourite: false,
    best_brew: false,
    chart_data: false,
    profiles: [],
    rating: { upper: 5, lower: -1 },
  };
  await startWithWaters(page, {
    ...data,
    SETTINGS: [
      {
        ...data.SETTINGS[0],
        brew_filter: { OPEN: filtered, ARCHIVED: filtered },
      },
    ],
  });

  await waterAction(page, WATERS.bottled, 'Archive');

  await expect(toast(page, `“${WATERS.bottled}” archived`)).toBeVisible();
  expect(await waterNames(page)).toEqual([WATERS.tap, WATERS.spring]);
  await expect(waterCardButton(page, WATERS.spring)).toBeFocused();
  await expect
    .poll(async () => (await storedWater(page, WATERS.bottled))?.finished)
    .toBe(true);
  // The filter of the brews no longer names a water the lists do not offer.
  await expect
    .poll(async () => {
      const [settings] =
        (await readStoredValue<
          { brew_filter: { OPEN: { water: string[] } } }[]
        >(page, 'SETTINGS')) ?? [];
      return settings.brew_filter.OPEN.water;
    })
    .toEqual([]);

  await toastButton(page, `“${WATERS.bottled}” archived`, 'Undo').click();

  await expect
    .poll(() => waterNames(page))
    .toEqual([WATERS.tap, WATERS.bottled, WATERS.spring]);
  const stored = await storedWater(page, WATERS.bottled);
  expect(stored?.finished).toBe(false);
  expect(stored?.config.uuid).toBe(bottled.config.uuid);
});

test('restoring an archived water brings it back to the current ones', async ({
  page,
}) => {
  await startWithWaters(page);
  await waterArchiveRow(page).click();

  await waterAction(page, WATERS.archived, 'Restore');

  await expect(toast(page, `“${WATERS.archived}” restored`)).toBeVisible();
  await expect(waterArchiveRow(page)).toHaveCount(0);
  await expect.poll(() => waterNames(page)).toContain(WATERS.archived);
  await expect
    .poll(async () => (await storedWater(page, WATERS.archived))?.finished)
    .toBe(false);
});

test('a water without brews is deleted after the plain question once Undo is gone', async ({
  page,
}) => {
  const data = createWaterDataSet();
  await startWithWaters(page, data);
  const spring = data.WATER.find((water) => water.name === WATERS.spring)!;

  await waterAction(page, WATERS.spring, 'Delete');
  await answerDeleteQuestion(page, WATERS.spring, 'No');
  await expect.poll(() => waterNames(page)).toContain(WATERS.spring);

  await waterAction(page, WATERS.spring, 'Delete');
  await answerDeleteQuestion(page, WATERS.spring, 'Yes');
  await expect(toast(page, `“${WATERS.spring}” deleted`)).toBeVisible();
  // The last card left: the focus goes to the one before it.
  expect(await waterNames(page)).toEqual([WATERS.tap, WATERS.bottled]);
  await expect(waterCardButton(page, WATERS.bottled)).toBeFocused();
  // Nothing is deleted while Undo is offered.
  expect(await storedWaters(page)).toEqual(data.WATER);

  await toastButton(page, `“${WATERS.spring}” deleted`, 'Close').click();

  await expect
    .poll(() => storedWaters(page))
    .toEqual(data.WATER.filter((water) => water !== spring));
  expect(await storedBrews(page)).toEqual(data.BREWS);
  await expect
    .poll(() => readStoredValue(page, 'DELETION_JOURNAL'))
    .toEqual([
      expect.objectContaining({
        collection: 'WATER',
        uuid: spring.config.uuid,
      }),
    ]);
});

test('Undo keeps a water that was to be deleted', async ({ page }) => {
  const data = createWaterDataSet();
  await startWithWaters(page, data);

  await waterAction(page, WATERS.spring, 'Delete');
  await answerDeleteQuestion(page, WATERS.spring, 'Yes');
  await toastButton(page, `“${WATERS.spring}” deleted`, 'Undo').click();

  await expect.poll(() => waterNames(page)).toContain(WATERS.spring);
  expect(await storedWaters(page)).toEqual(data.WATER);
  expect(await readStoredValue(page, 'DELETION_JOURNAL')).toBeNull();
});

test('a water with brews is archived instead, or deleted, and its brews stay without it', async ({
  page,
}) => {
  const data = createWaterDataSet();
  await startWithWaters(page, data);
  const bottled = data.WATER.find((water) => water.name === WATERS.bottled)!;

  await waterAction(page, WATERS.bottled, 'Delete');
  await expect(
    page.getByRole('dialog', { name: `Delete “${WATERS.bottled}”?` }),
  ).toBeVisible();
  await expect(
    page.getByText(
      'Used in 3 brews. They keep their values, only without this water.',
      {
        exact: false,
      },
    ),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Archive instead' }).click();
  await expect(toast(page, `“${WATERS.bottled}” archived`)).toBeVisible();
  await expect
    .poll(async () => (await storedWater(page, WATERS.bottled))?.finished)
    .toBe(true);

  await waterArchiveRow(page).click();
  await waterAction(page, WATERS.bottled, 'Delete');
  await page.getByRole('button', { name: 'Delete anyway' }).click();
  await expect(toast(page, `“${WATERS.bottled}” deleted`)).toBeVisible();
  await toastButton(page, `“${WATERS.bottled}” deleted`, 'Close').click();

  await expect
    .poll(async () => (await storedWater(page, WATERS.bottled)) === undefined)
    .toBe(true);
  // Every brew stays; those made with the water lose only the water.
  const brews = await storedBrews(page);
  const kept = (seeded: SyntheticBrew) =>
    seeded.water === bottled.config.uuid
      ? expect.objectContaining({
          config: expect.objectContaining({ uuid: seeded.config.uuid }),
          water: '',
        })
      : seeded;
  expect(brews).toEqual(data.BREWS.map(kept));
});

test('"Show brews" lists the brews of the water, newest first', async ({
  page,
}) => {
  await startWithWaters(page);

  // The hidden comma before the count starts a word of its own.
  await waterAction(page, WATERS.bottled, /^Show brews ?, 3$/);

  await expect(page.getByRole('dialog', { name: 'Brews' })).toBeVisible();
  // The water page behind the dialog is hidden, so these are the brews of the dialog.
  const dates = page.getByRole('listitem').getByRole('heading', { level: 2 });
  await expect(dates).toHaveCount(3);
  for (const [i, date] of [
    localDateTime('2026-02-25T09:00:00+01:00'),
    localDateTime('2026-02-24T09:00:00+01:00'),
    localDateTime('2026-02-23T09:00:00+01:00'),
  ].entries()) {
    await expect(dates.nth(i)).toHaveAccessibleName(date);
  }
});
