import { expect, type Locator, type Page } from '@playwright/test';

import { BEANS, createBeanDataSet, type BeanDataSet } from './bean-data';
import { BEAN_TEST_NOW } from './beans';
import { openFromProfile } from './profile';
import { seedDatabase } from './seed';
import { readStoredValue } from './stored-values';
import type { SyntheticWater } from './synthetic-data';

/**
 * Data and helpers for the water tests. The data set is the one of the bean tests with four
 * waters, the water section switched on and the water field shown in the brew form. The water
 * page sorts the names by language, the water chooser keeps the stored order.
 */

export const WATERS = {
  /** Custom water with every mineral, a note of two lines and the latest brew. */
  tap: 'Tap water',
  /** A Pure Coffee Water recipe with three brews. */
  bottled: 'Bottled water',
  /** An empirical water, never used. */
  spring: 'Öko-Quelle',
  /** Archived, with one old brew. */
  archived: 'Zisterne',
} as const;

export const TAP_NOTE = 'Filtered\nat home';

export interface WaterTestSettings {
  show_water_section: boolean;
  show_archived_waters: boolean;
  manage_parameters: { water: boolean };
}

export type WaterDataSet = Omit<BeanDataSet, 'SETTINGS'> & {
  SETTINGS: (BeanDataSet['SETTINGS'][number] & WaterTestSettings)[];
};

function waterUuid(index: number): string {
  return `water-000-4000-8000-${String(index).padStart(12, '0')}`;
}

/** The units of all minerals; the app stores the key of `WATER_UNIT`. */
function units(unit: string) {
  return {
    general_hardness_type: unit,
    total_alkalinity_type: unit,
    calcium_type: unit,
    magnesium_type: unit,
    sodium_type: unit,
    potassium_type: unit,
    chloride_type: unit,
    sulfate_type: unit,
  };
}

export function createWaterDataSet(
  settings: Partial<WaterTestSettings> = {},
): WaterDataSet {
  const base = createBeanDataSet({ now: BEAN_TEST_NOW });
  const created = Math.floor(BEAN_TEST_NOW.getTime() / 1000) - 365 * 86_400;
  const water = (
    index: number,
    name: string,
    values: Partial<SyntheticWater> = {},
  ): SyntheticWater => ({
    name,
    note: '',
    config: {
      uuid: waterUuid(index),
      unix_timestamp: created + index,
      created_at: (created + index) * 1000,
      updated_at: 0,
      rev: 0,
      updated_by: '',
    },
    attachments: [],
    finished: false,
    general_hardness: 0,
    total_alkalinity: 0,
    calcium: 0,
    magnesium: 0,
    sodium: 0,
    potassium: 0,
    chloride: 0,
    sulfate: 0,
    tds: 0,
    ...units('UNKNOWN'),
    tds_type: 'PPM',
    type: 'CUSTOM_WATER',
    ...values,
  });
  const tap = water(1, WATERS.tap, {
    note: TAP_NOTE,
    general_hardness: 8.5,
    total_alkalinity: 5,
    calcium: 40,
    magnesium: 12,
    sodium: 6,
    potassium: 2,
    chloride: 20,
    sulfate: 30,
    tds: 150,
    ...units('MG_L'),
    general_hardness_type: 'DH',
    total_alkalinity_type: 'DH',
  });
  const bottled = water(2, WATERS.bottled, {
    type: 'PURE_COFFEE_WATER',
    general_hardness: 65,
    total_alkalinity: 45,
    tds: 110,
    ...units('MG_L'),
    note: 'https://www.purecoffeewater.com/',
  });
  const spring = water(3, WATERS.spring, { type: 'EMPIRICAL_WATER_SPRING' });
  const archived = water(4, WATERS.archived, { finished: true });

  const bean = (name: string) =>
    base.BEANS.find((entry) => entry.name === name)!.config.uuid;
  const latest = [...base.BREWS].sort(
    (a, b) => b.config.unix_timestamp - a.config.unix_timestamp,
  )[0];
  // The beverage quantity counts before the amount of water put in.
  const bottledQuantities = [
    { brew_quantity: 400, brew_beverage_quantity: 0 },
    { brew_quantity: 400, brew_beverage_quantity: 380.25 },
    { brew_quantity: 400, brew_beverage_quantity: 0 },
  ];
  const brews = base.BREWS.map((brew) => {
    if (brew === latest) {
      return {
        ...brew,
        water: tap.config.uuid,
        brew_quantity: 250,
        brew_beverage_quantity: 0,
      };
    }
    if (brew.bean === bean(BEANS.overused)) {
      return {
        ...brew,
        water: bottled.config.uuid,
        ...bottledQuantities.shift(),
      };
    }
    if (brew.bean === bean(BEANS.archived)) {
      return {
        ...brew,
        water: archived.config.uuid,
        brew_quantity: 200,
        brew_beverage_quantity: 0,
      };
    }
    return { ...brew, water: '' };
  });

  return {
    ...base,
    BREWS: brews,
    WATER: [tap, bottled, spring, archived],
    SETTINGS: [
      {
        ...base.SETTINGS[0],
        show_water_section: true,
        show_archived_waters: true,
        manage_parameters: { water: true },
        ...settings,
      },
    ],
  };
}

/**
 * Starts the app as an installation that holds the water data set, with the browser clock at
 * `BEAN_TEST_NOW`, and shows the water page.
 */
export async function startWithWaters(
  page: Page,
  data: object = createWaterDataSet(),
): Promise<void> {
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, data);
  await page.goto('/');
  await openWaterPage(page);
}

export async function openWaterPage(page: Page): Promise<void> {
  await openFromProfile(page, 'Water');
  await expect(
    page.getByRole('button', { name: 'Add water recipe' }),
  ).toBeVisible();
}

/** The cards of the water page. A card has neither a role nor a name, so it is found by its element. */
export function waterCards(page: Page): Locator {
  return page.locator('water-information-card').filter({ visible: true });
}

export function waterCard(page: Page, name: string): Locator {
  return waterCards(page).filter({
    has: page.getByRole('heading', { level: 2, name, exact: true }),
  });
}

/** The names of the cards on screen, from top to bottom. */
export async function waterNames(page: Page): Promise<string[]> {
  return (await waterCards(page).getByRole('heading').allInnerTexts()).map(
    (name) => name.trim(),
  );
}

/** One of the tabs "Current" and "Archive" above the list. */
export function waterSegment(page: Page, name: 'Current' | 'Archive'): Locator {
  return page.locator('app-water').getByRole('tab', { name, exact: true });
}

/** Opens the menu of a water card. */
export async function openWaterMenu(page: Page, name: string): Promise<void> {
  await waterCard(page, name)
    .getByRole('button', { name: `More actions for ${name}` })
    .click();
}

/** Opens the menu of a water card and picks an entry. */
export async function waterAction(
  page: Page,
  name: string,
  action: string,
): Promise<void> {
  await openWaterMenu(page, name);
  await page.getByRole('menuitem', { name: action, exact: true }).click();
}

/** A text field of a water dialog; see `beanField` for the disabled copy. */
export function waterField(page: Page, name: string | RegExp): Locator {
  return page.getByRole('textbox', {
    name,
    exact: typeof name === 'string',
    disabled: false,
  });
}

export async function storedWaters(page: Page): Promise<SyntheticWater[]> {
  return (await readStoredValue<SyntheticWater[]>(page, 'WATER')) ?? [];
}

export async function storedWater(
  page: Page,
  name: string,
): Promise<SyntheticWater | undefined> {
  return (await storedWaters(page)).find((water) => water.name === name);
}
