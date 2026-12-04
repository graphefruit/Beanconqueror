import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { dialogsClosed, NO_BEAN_FILTER, showTab } from './support/beans';
import { localDateTime } from './support/local-time';
import {
  createMillDataSet,
  millAction,
  millCard,
  millNames,
  MILLS,
  millSegment,
  openMillMenu,
  startWithMills,
  storedMill,
  storedMills,
} from './support/mills';
import { readStoredValue } from './support/stored-values';
import { toast } from './support/toast';

/**
 * Characterization of the menu of a grinder card as it works today: details, archiving,
 * deleting a grinder without brews and the brews of a grinder. Deleting a grinder with brews is
 * in delete-with-brews.spec.ts.
 */

async function menuEntries(page: Page, name: string): Promise<string[]> {
  await openMillMenu(page, name);
  // Ionic puts the content of a sheet into its dialog through a slot, so it is found by element.
  const entries = page.locator('actions-popover ion-item');
  await expect(entries.first()).toBeVisible();
  const texts = await entries.allInnerTexts();
  await page.keyboard.press('Escape');
  await dialogsClosed(page);
  return texts.map((entry) => entry.trim());
}

test('the menu offers archiving only for a current grinder', async ({
  page,
}) => {
  await startWithMills(page);

  expect(await menuEntries(page, MILLS.hand)).toEqual([
    'Details',
    'Edit',
    'Show brews',
    'Archive',
    'Delete',
  ]);
  await showTab(millSegment(page, 'Archive'));
  expect(await menuEntries(page, MILLS.archived)).toEqual([
    'Details',
    'Edit',
    'Show brews',
    'Delete',
  ]);
});

test('a tap on a card and "Details" show the grinder read-only', async ({
  page,
}) => {
  await startWithMills(page);
  const details = page.getByRole('dialog', { name: 'Grinder details' });

  for (const open of [
    () => millCard(page, MILLS.electric).locator('ion-card').click(),
    () => millAction(page, MILLS.electric, 'Details'),
  ]) {
    await open();
    await expect(details).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Grinder details' }),
    ).toBeVisible();
    await expect(page.getByText('Name:', { exact: true })).toBeVisible();
    await expect(
      page.locator('app-mill-detail').getByText(MILLS.electric, {
        exact: true,
      }),
    ).toBeVisible();
    await expect(page.getByText('Notes:', { exact: true })).toBeVisible();
    await expect(page.locator('app-mill-detail pre')).toHaveText(
      'Burrs changed\nin spring',
      { useInnerText: true },
    );
    for (const ability of ['Has adjustable speed:', 'Has timer:']) {
      const box = page.getByRole('checkbox', { name: ability });
      await expect(box).toBeChecked();
      await expect(box).toBeDisabled();
    }
    await page.getByRole('button', { name: 'Cancel' }).click();
    await dialogsClosed(page);
  }

  await millAction(page, MILLS.unused, 'Details');
  for (const ability of ['Has adjustable speed:', 'Has timer:']) {
    await expect(
      page.getByRole('checkbox', { name: ability }),
    ).not.toBeChecked();
  }
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await dialogsClosed(page);
});

test('archiving a grinder moves it to the archive and resets the brew and bean filters', async ({
  page,
}) => {
  const data = createMillDataSet();
  const hand = data.MILL.find((mill) => mill.name === MILLS.hand)!;
  const [settings] = data.SETTINGS;
  const filtered = {
    mill: [hand.config.uuid],
    bean: [],
    method_of_preparation: [],
    method_of_preparation_tools: [],
    water: [],
    favourite: true,
    best_brew: false,
    chart_data: false,
    profiles: [],
    rating: { upper: 5, lower: -1 },
  };
  const favourites = { ...NO_BEAN_FILTER, favourite: true };
  await startWithMills(page, {
    ...data,
    SETTINGS: [
      {
        ...settings,
        brew_filter: { OPEN: filtered, ARCHIVED: filtered },
        bean_filter: {
          OPEN: favourites,
          ARCHIVED: favourites,
          FROZEN: favourites,
        },
      },
    ],
  });

  await millAction(page, MILLS.hand, 'Archive');

  await expect(toast(page, 'Grinder has been archived')).toBeVisible();
  await dialogsClosed(page);
  expect(await millNames(page)).toEqual([MILLS.electric, MILLS.unused]);
  const stored = await storedMill(page, MILLS.hand);
  expect(stored).toEqual({
    ...hand,
    finished: true,
    config: {
      ...hand.config,
      rev: 1,
      updated_at: expect.any(Number),
      updated_by: expect.any(String),
    },
  });
  await expect
    .poll(async () => {
      const [after] =
        (await readStoredValue<
          {
            brew_filter: Record<string, { mill: string[]; favourite: boolean }>;
            bean_filter: Record<string, { favourite: boolean }>;
          }[]
        >(page, 'SETTINGS')) ?? [];
      return [
        after.brew_filter.OPEN.mill,
        after.brew_filter.ARCHIVED.mill,
        after.brew_filter.OPEN.favourite,
        after.bean_filter.OPEN.favourite,
        after.bean_filter.FROZEN.favourite,
      ];
    })
    .toEqual([[], [], false, false, false]);

  await showTab(millSegment(page, 'Archive'));
  expect(await millNames(page)).toEqual([MILLS.hand, MILLS.archived]);
});

test('a grinder without brews is deleted after a question', async ({
  page,
}) => {
  const data = createMillDataSet();
  await startWithMills(page, data);
  const unused = data.MILL.find((mill) => mill.name === MILLS.unused)!;

  await millAction(page, MILLS.unused, 'Delete');
  const question = page.getByRole('alertdialog');
  await expect(question).toHaveAccessibleName(
    'Are you sure? Delete grinder? No brews will be deleted.',
  );
  await question.getByRole('button', { name: 'Yes' }).click();

  await expect(toast(page, 'Grinder has been deleted')).toBeVisible();
  await dialogsClosed(page);
  expect(await millNames(page)).toEqual([MILLS.electric, MILLS.hand]);
  expect(await storedMills(page)).toEqual(
    data.MILL.filter((mill) => mill !== unused),
  );
  expect(((await readStoredValue<unknown[]>(page, 'BREWS')) ?? []).length).toBe(
    data.BREWS.length,
  );
  await expect
    .poll(() => readStoredValue(page, 'DELETION_JOURNAL'))
    .toEqual([
      expect.objectContaining({ collection: 'MILL', uuid: unused.config.uuid }),
    ]);
});

test('"Show brews" lists the brews of the grinder, newest first', async ({
  page,
}) => {
  await startWithMills(page);

  await millAction(page, MILLS.hand, 'Show brews');

  await expect(page.getByRole('dialog', { name: 'Brews' })).toBeVisible();
  // The grinder page behind the dialog is hidden, so these are the brews of the dialog.
  const dates = page.getByRole('listitem').getByRole('heading', { level: 2 });
  await expect(dates).toHaveCount(5);
  for (const [i, date] of [
    localDateTime('2026-02-26T09:00:00+01:00'),
    localDateTime('2026-02-25T09:00:00+01:00'),
    localDateTime('2026-02-24T09:00:00+01:00'),
    localDateTime('2026-02-23T09:00:00+01:00'),
    localDateTime('2026-01-15T09:00:00+01:00'),
  ].entries()) {
    await expect(dates.nth(i)).toHaveAccessibleName(date);
  }
  await expect(
    page.getByRole('listitem').getByText(MILLS.hand, { exact: true }),
  ).toHaveCount(5);
});
