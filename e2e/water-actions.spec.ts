import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { dialogsClosed, showTab } from './support/beans';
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
  waterCard,
  waterNames,
  WATERS,
  waterSegment,
} from './support/waters';

/**
 * Characterization of the menu of a water card as it works today: details, archiving, deleting
 * a water with and without brews, and the brews of a water.
 */

async function menuEntries(page: Page, name: string): Promise<string[]> {
  await openWaterMenu(page, name);
  // Ionic puts the content of a sheet into its dialog through a slot, so it is found by element.
  const entries = page.locator('actions-popover ion-item');
  await expect(entries.first()).toBeVisible();
  const texts = await entries.allInnerTexts();
  await page.keyboard.press('Escape');
  await dialogsClosed(page);
  return texts.map((entry) => entry.trim());
}

async function storedBrews(page: Page): Promise<SyntheticBrew[]> {
  return (await readStoredValue<SyntheticBrew[]>(page, 'BREWS')) ?? [];
}

test('the menu offers archiving only for a current water and the photos only with photos', async ({
  page,
  baseURL,
}) => {
  const data = createWaterDataSet();
  data.WATER[0].attachments = [
    `${baseURL}/assets/img/empirical_water_spring.png`,
  ];
  await startWithWaters(page, data);

  expect(await menuEntries(page, WATERS.bottled)).toEqual([
    'Details',
    'Edit',
    'Archive',
    'Show brews',
    'Delete',
  ]);
  expect(await menuEntries(page, WATERS.tap)).toEqual([
    'Details',
    'Edit',
    'Archive',
    'Show brews',
    'Photo Gallery',
    'Delete',
  ]);
  await showTab(waterSegment(page, 'Archive'));
  expect(await menuEntries(page, WATERS.archived)).toEqual([
    'Details',
    'Edit',
    'Show brews',
    'Delete',
  ]);
});

test('a tap on a card and "Details" show the water read-only', async ({
  page,
}) => {
  await startWithWaters(page);
  const details = page.getByRole('dialog', { name: 'Details' });
  const detail = page.locator('app-water-detail');

  for (const open of [
    () => waterCard(page, WATERS.tap).locator('ion-card').click(),
    () => waterAction(page, WATERS.tap, 'Details'),
  ]) {
    await open();
    await expect(details).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Details' }),
    ).toBeVisible();
    const fields = await detail
      .locator('ion-label')
      .evaluateAll((labels) =>
        labels.map((label) => (label as HTMLElement).innerText.trim()),
      );
    // Chloride and sulfate are left out.
    expect(fields).toEqual([
      'Name:\nTap water',
      'General hardness (GH):\n8.5 °dH',
      'Total alkalinity (KH):\n5 °dH',
      'Calcium (Ca):\n40 mg/L',
      'Magnesium (Mg):\n12 mg/L',
      'Sodium (Na):\n6 mg/L',
      'Potassium (K):\n2 mg/L',
      'Total dissolved solids (TDS):\n150 ppm',
      'Notes?:\nFiltered\nat home',
    ]);
    const archived = page.getByRole('checkbox', { name: 'Archive?:' });
    await expect(archived).not.toBeChecked();
    await expect(archived).toBeDisabled();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await dialogsClosed(page);
  }

  await showTab(waterSegment(page, 'Archive'));
  await waterAction(page, WATERS.archived, 'Details');
  await expect(page.getByRole('checkbox', { name: 'Archive?:' })).toBeChecked();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await dialogsClosed(page);
});

test('archiving a water moves it to the archive and keeps the brew filter', async ({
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

  await expect(toast(page, 'Water has been archived')).toBeVisible();
  await dialogsClosed(page);
  expect(await waterNames(page)).toEqual([WATERS.spring, WATERS.tap]);
  expect(await storedWater(page, WATERS.bottled)).toEqual({
    ...bottled,
    finished: true,
    config: {
      ...bottled.config,
      rev: 1,
      updated_at: expect.any(Number),
      updated_by: expect.any(String),
    },
  });
  const [settings] =
    (await readStoredValue<
      { brew_filter: Record<string, { water: string[] }> }[]
    >(page, 'SETTINGS')) ?? [];
  expect(settings.brew_filter.OPEN.water).toEqual([bottled.config.uuid]);

  await showTab(waterSegment(page, 'Archive'));
  expect(await waterNames(page)).toEqual([WATERS.bottled, WATERS.archived]);
});

test('a water without brews is deleted after a question', async ({ page }) => {
  const data = createWaterDataSet();
  await startWithWaters(page, data);
  const spring = data.WATER.find((water) => water.name === WATERS.spring)!;

  await waterAction(page, WATERS.spring, 'Delete');
  const question = page.getByRole('alertdialog');
  await expect(question).toHaveAccessibleName(
    'Are you sure? Delete water? All referenced brews will be updated and will not be deleted',
  );
  await question.getByRole('button', { name: 'Yes' }).click();

  await expect(toast(page, 'Water has been deleted')).toBeVisible();
  await dialogsClosed(page);
  expect(await waterNames(page)).toEqual([WATERS.bottled, WATERS.tap]);
  expect(await storedWaters(page)).toEqual(
    data.WATER.filter((water) => water !== spring),
  );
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

test('deleting a water takes it out of its brews and keeps them', async ({
  page,
}) => {
  const data = createWaterDataSet();
  await startWithWaters(page, data);
  const bottled = data.WATER.find((water) => water.name === WATERS.bottled)!;

  await waterAction(page, WATERS.bottled, 'Delete');
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Yes' })
    .click();

  await expect(toast(page, 'Water has been deleted')).toBeVisible();
  await dialogsClosed(page);
  expect(await waterNames(page)).toEqual([WATERS.spring, WATERS.tap]);
  expect(await storedWaters(page)).toEqual(
    data.WATER.filter((water) => water !== bottled),
  );
  const brews = await storedBrews(page);
  expect(brews).toHaveLength(data.BREWS.length);
  for (const seeded of data.BREWS) {
    const brew = brews.find((b) => b.config.uuid === seeded.config.uuid)!;
    if (seeded.water === bottled.config.uuid) {
      expect(brew.water).toBe('');
      expect(brew.config.rev).toBe(1);
    } else {
      expect(brew).toEqual(seeded);
    }
  }
});

test('cancelling the question keeps the water', async ({ page }) => {
  const data = createWaterDataSet();
  await startWithWaters(page, data);

  await waterAction(page, WATERS.tap, 'Delete');
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'No' })
    .click();

  await dialogsClosed(page);
  expect(await waterNames(page)).toEqual([
    WATERS.bottled,
    WATERS.spring,
    WATERS.tap,
  ]);
  expect(await storedWaters(page)).toEqual(data.WATER);
});

test('"Show brews" lists the brews of the water, newest first', async ({
  page,
}) => {
  await startWithWaters(page);

  await waterAction(page, WATERS.bottled, 'Show brews');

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
