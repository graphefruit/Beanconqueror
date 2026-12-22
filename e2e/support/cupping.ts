import { expect, type Locator, type Page } from '@playwright/test';

import { beanAction, openBeansTab } from './beans';
import { BREW_TEST_START, brewAction } from './brew-form';
import { startWithFirstBrew, type FirstBrewData } from './first-brew';
import { readStoredValue } from './stored-values';

/**
 * Helpers for the cupping page ("Cupping" in the menu of a brew or a bean card), its aroma sheet
 * and the sheet that shows a cupping. They start from the data of the first brew: one bean, a V60,
 * one grinder and one brew.
 */

export const CUPPING_BEAN = 'Ethiopia Yirgacheffe Natural';

/** `src/interfaces/cupping/iCupping.ts`. */
export interface StoredCupping {
  dry_fragrance: number;
  wet_aroma: number;
  brightness: number;
  flavor: number;
  body: number;
  finish: number;
  sweetness: number;
  clean_cup: number;
  complexity: number;
  uniformity: number;
  cuppers_correction: number;
  notes: string;
}

/** `src/interfaces/flavor/iFlavor.ts`: the picked aromas by their number, set to true. */
export interface StoredFlavor {
  predefined_flavors: Record<string, boolean>;
  custom_flavors: string[];
}

interface Cupped {
  cupping: StoredCupping;
  cupped_flavor: StoredFlavor;
}

/** The ten values the radar draws, in its order, then the cupper's correction. */
export const CUPPING_VALUES = [
  ['dry_fragrance', 'Dry Fragrance'],
  ['wet_aroma', 'Wet Aroma'],
  ['brightness', 'Brightness'],
  ['flavor', 'Flavour'],
  ['body', 'Body'],
  ['finish', 'Finish'],
  ['sweetness', 'Sweetness'],
  ['clean_cup', 'Clean Cup'],
  ['complexity', 'Complexity'],
  ['uniformity', 'Uniformity'],
  ['cuppers_correction', 'Cuppers Correction'],
] as const satisfies readonly (readonly [keyof StoredCupping, string])[];

/** A cupping with values that sum up to 75.5, the correction included. */
export const SEEDED_CUPPING: StoredCupping = {
  dry_fragrance: 7.5,
  wet_aroma: 7,
  brightness: 6.5,
  flavor: 8,
  body: 6,
  finish: 7,
  sweetness: 8.5,
  clean_cup: 9,
  complexity: 5.5,
  uniformity: 6,
  cuppers_correction: 4.5,
  notes: 'Juicy',
};

/** Lime (4) and Green apple (11) from the common aromas, plus one of the user's own. */
export const SEEDED_FLAVOR: StoredFlavor = {
  predefined_flavors: { '4': true, '11': true },
  custom_flavors: ['Hibiscus'],
};

/**
 * Starts with the first brew's data, the brew and the bean optionally cupped already, and shows
 * the Brews tab at `BREW_TEST_START`.
 */
export async function startForCupping(
  page: Page,
  cupped: { brew?: Partial<Cupped>; bean?: Partial<Cupped> } = {},
): Promise<void> {
  await page.clock.install({ time: BREW_TEST_START });
  await startWithFirstBrew(page, BREW_TEST_START, (data: FirstBrewData) => {
    Object.assign(data.BREWS[0], structuredClone(cupped.brew ?? {}));
    Object.assign(data.BEANS[0], structuredClone(cupped.bean ?? {}));
  });
}

/** The cupping page of a brew or a bean. */
export function cuppingPage(page: Page): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return page.locator('app-cupping-page');
}

/** Opens the cupping page of the brew and waits until it has slid in. */
export async function openBrewCupping(page: Page): Promise<void> {
  await brewAction(page, 'Cupping');
  await cuppingShown(page);
}

/** Opens the cupping page of the bean from its card on the Beans tab. */
export async function openBeanCupping(page: Page): Promise<void> {
  await openBeansTab(page);
  await beanAction(page, CUPPING_BEAN, 'Cupping');
  await cuppingShown(page);
}

async function cuppingShown(page: Page): Promise<void> {
  // A trial click waits until the modal has finished sliding in.
  await cuppingPage(page)
    .getByRole('button', { name: 'Save' })
    .click({ trial: true });
}

/** The field of a value, by the name of the value. */
export function cuppingField(page: Page, label: string): Locator {
  return cuppingPage(page).getByRole('textbox', { name: label, exact: true });
}

/** − or + of a value; its name carries the value ("Body 6.0, increase"). */
export function cuppingStep(
  page: Page,
  label: string,
  direction: 'decrease' | 'increase',
): Locator {
  return cuppingPage(page).getByRole('button', {
    name: new RegExp(`^${label} .*, ${direction}$`),
  });
}

/** The score at the head of the sheet of values: the number shown. */
export function cuppingScore(page: Page): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return cuppingPage(page).locator('.score .number');
}

/** The dots of the set features in the small net beside the score. */
export function cuppingNetDots(page: Page): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return cuppingPage(page).locator('app-cupping-net .dot');
}

/** An aroma row of the aroma sheet, by the start of its name. */
export function flavorRow(page: Page, name: string): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return flavorSheet(page)
    .locator('.row')
    .filter({
      has: page.getByRole('checkbox', { name: new RegExp(`^${name}\\b`) }),
    });
}

/** The aromas listed on the cupping page. */
export function cuppingAromas(page: Page): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return cuppingPage(page).locator('app-flavor-list');
}

/** The aroma sheet, over the cupping page. */
export function flavorSheet(page: Page): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return page.locator('app-cupping-flavor-sheet');
}

/** The sheet that shows a cupping to read, with its net. */
export function cuppingSheet(page: Page): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return page.locator('app-cupping-view-sheet');
}

async function storedCupped(page: Page, key: 'BREWS' | 'BEANS') {
  const [entry] = (await readStoredValue<Cupped[]>(page, key)) ?? [];
  return entry;
}

export async function storedBrewCupping(page: Page): Promise<Cupped> {
  const brew = await storedCupped(page, 'BREWS');
  return { cupping: brew.cupping, cupped_flavor: brew.cupped_flavor };
}

export async function storedBeanCupping(page: Page): Promise<Cupped> {
  const bean = await storedCupped(page, 'BEANS');
  return { cupping: bean.cupping, cupped_flavor: bean.cupped_flavor };
}
