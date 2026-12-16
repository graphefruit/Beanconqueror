import { expect, type Locator, type Page } from '@playwright/test';

import { beanAction, openBeansTab, showTab } from './beans';
import { BREW_TEST_START, brewAction } from './brew-form';
import { startWithFirstBrew, type FirstBrewData } from './first-brew';
import { readStoredValue } from './stored-values';

/**
 * Helpers for the tasting dialog ("Cupping" in the menu of a brew or a bean card) and its aroma
 * picker. Both start from the data of the first brew: one bean, a V60, one grinder and one brew.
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

/** Opens the tasting dialog of the brew and waits until it has slid in. */
export async function openBrewCupping(page: Page): Promise<void> {
  await brewAction(page, 'Cupping');
  await cuppingShown(page);
}

/** Opens the tasting dialog of the bean from its card on the Beans tab. */
export async function openBeanCupping(page: Page): Promise<void> {
  await openBeansTab(page);
  await beanAction(page, CUPPING_BEAN, 'Cupping');
  await cuppingShown(page);
}

async function cuppingShown(page: Page): Promise<void> {
  // A trial click waits until the modal has finished sliding in.
  await page.getByRole('button', { name: 'Save' }).click({ trial: true });
}

/** One of the tabs "Aroma" and "Systematic cupping" of the tasting dialog. */
export function cuppingTab(
  page: Page,
  name: 'Aroma' | 'Systematic cupping',
): Locator {
  return page.locator('brew-cupping').getByRole('tab', { name, exact: true });
}

/** Shows the cupping tab and waits until its radar is drawn. */
export async function showCuppingRadar(page: Page): Promise<void> {
  await showTab(cuppingTab(page, 'Systematic cupping'));
  await expect(page.locator('cupping-radar canvas')).toBeVisible();
}

export function cuppingSlider(page: Page, label: string): Locator {
  return page
    .locator('cupping-radar')
    .getByRole('slider', { name: label, exact: true });
}

/** The line under the radar with the sum of all values. */
export function cuppingScore(page: Page): Locator {
  return page.locator('cupping-radar').getByText(/^Score: /);
}

/** Opens the aroma picker from the aroma tab and waits until it has its stored aromas. */
export async function openFlavorPicker(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Add aromas/flavors' }).click();
  await expect(
    page.getByRole('checkbox', { name: 'Lime', exact: true }),
  ).toBeVisible();
}

/** The aroma picker, the dialog on top of the tasting dialog. */
export function flavorPicker(page: Page): Locator {
  return page.locator('app-brew-flavor-picker');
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

/** The diagram of the radar of a cupping. */
export function cuppingDiagram(page: Page): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return page.locator('cupping-radar canvas');
}
