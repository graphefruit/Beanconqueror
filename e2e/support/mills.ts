import { expect, type Locator, type Page } from '@playwright/test';

import { BEANS, createBeanDataSet, type BeanDataSet } from './bean-data';
import { BEAN_TEST_NOW } from './beans';
import { openFromProfile } from './profile';
import { seedDatabase } from './seed';
import { readStoredValue } from './stored-values';
import type { SyntheticMill } from './synthetic-data';

/**
 * Data and helpers for the grinder tests. The data set is the one of the bean tests with four
 * grinders instead of one: the names sort differently on the grinder page (by locale) and in the
 * grinder chooser (by character code), and each grinder shows other values on its card.
 */

export const MILLS = {
  /** Has every brew of the bean data set but the two below. */
  hand: 'Hand grinder',
  /** Adjustable speed and a timer; the latest brew, with a speed. */
  electric: 'Electric grinder',
  /** Never used, with a note of two lines. */
  unused: 'Öl-Mühle',
  /** Archived, with one old brew. */
  archived: 'Zassenhaus',
} as const;

export const ELECTRIC_NOTE = 'Burrs changed\nin spring';

export interface MillTestSettings {
  show_archived_mills: boolean;
}

export type MillDataSet = Omit<BeanDataSet, 'SETTINGS'> & {
  SETTINGS: (BeanDataSet['SETTINGS'][number] & MillTestSettings)[];
};

function millUuid(index: number): string {
  return `mill-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

export function createMillDataSet(
  settings: Partial<MillTestSettings> = {},
): MillDataSet {
  const base = createBeanDataSet({ now: BEAN_TEST_NOW });
  const [template] = base.MILL;
  const mill = (
    index: number,
    name: string,
    values: Partial<SyntheticMill> = {},
  ): SyntheticMill => ({
    ...template,
    name,
    note: '',
    finished: false,
    attachments: [],
    has_adjustable_speed: false,
    has_timer: false,
    config: {
      ...template.config,
      uuid: millUuid(index),
      unix_timestamp: template.config.unix_timestamp + index,
    },
    ...values,
  });
  const hand = mill(1, MILLS.hand);
  const electric = mill(2, MILLS.electric, {
    note: ELECTRIC_NOTE,
    has_adjustable_speed: true,
    has_timer: true,
  });
  const unused = mill(3, MILLS.unused);
  const archived = mill(4, MILLS.archived, { finished: true });

  const archivedBean = base.BEANS.find((bean) => bean.name === BEANS.archived)!
    .config.uuid;
  const latest = [...base.BREWS].sort(
    (a, b) => b.config.unix_timestamp - a.config.unix_timestamp,
  )[0];
  const brews = base.BREWS.map((brew) => {
    if (brew === latest) {
      return {
        ...brew,
        mill: electric.config.uuid,
        grind_size: '2.5',
        mill_speed: 800,
      };
    }
    if (brew.bean === archivedBean) {
      return { ...brew, mill: archived.config.uuid, grind_size: '18' };
    }
    return { ...brew, mill: hand.config.uuid, grind_size: '14' };
  });

  return {
    ...base,
    BREWS: brews,
    MILL: [hand, electric, unused, archived],
    SETTINGS: [{ ...base.SETTINGS[0], show_archived_mills: true, ...settings }],
  };
}

/**
 * Starts the app as an installation that holds the grinder data set, with the browser clock at
 * `BEAN_TEST_NOW`, and shows the grinder page. Returns the data the app started with.
 */
export async function startWithMills(
  page: Page,
  data: object = createMillDataSet(),
): Promise<void> {
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, data);
  await page.goto('/');
  await openMillPage(page);
}

export async function openMillPage(page: Page): Promise<void> {
  await openFromProfile(page, 'Grinders');
  await expect(page.getByRole('button', { name: 'Add grinder' })).toBeVisible();
}

/** The cards of the grinder page. A card has neither a role nor a name, so it is found by its element. */
export function millCards(page: Page): Locator {
  return page.locator('mill-information-card').filter({ visible: true });
}

export function millCard(page: Page, name: string): Locator {
  return millCards(page).filter({
    has: page.getByRole('heading', { level: 2, name, exact: true }),
  });
}

/** The names of the cards on screen, from top to bottom. */
export async function millNames(page: Page): Promise<string[]> {
  return (await millCards(page).getByRole('heading').allInnerTexts()).map(
    (name) => name.trim(),
  );
}

/** One of the tabs "Current" and "Archive" above the list. */
export function millSegment(page: Page, name: 'Current' | 'Archive'): Locator {
  return page.locator('mill').getByRole('tab', { name, exact: true });
}

/** Opens the menu of a grinder card. */
export async function openMillMenu(page: Page, name: string): Promise<void> {
  await millCard(page, name)
    .getByRole('button', { name: `Options for ${name}` })
    .click();
}

/** Opens the menu of a grinder card and picks an entry. */
export async function millAction(
  page: Page,
  name: string,
  action: string,
): Promise<void> {
  await openMillMenu(page, name);
  await page.getByRole('button', { name: action, exact: true }).click();
}

/** A text field of a grinder dialog; see `beanField` for the disabled copy. */
export function millField(page: Page, name: string | RegExp): Locator {
  return page.getByRole('textbox', {
    name,
    exact: typeof name === 'string',
    disabled: false,
  });
}

export async function storedMills(page: Page): Promise<SyntheticMill[]> {
  return (await readStoredValue<SyntheticMill[]>(page, 'MILL')) ?? [];
}

export async function storedMill(
  page: Page,
  name: string,
): Promise<SyntheticMill | undefined> {
  return (await storedMills(page)).find((mill) => mill.name === name);
}
