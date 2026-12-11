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
 * `BEAN_TEST_NOW`, and shows the grinder page.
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

/**
 * The cards of the grinder page: the rows of its list, each one button named
 * with the values of its grinder (R14).
 */
export function millCards(page: Page): Locator {
  return page.getByRole('listitem').filter({
    visible: true,
    has: page
      .getByRole('button', { expanded: false })
      .or(page.getByRole('button', { expanded: true })),
  });
}

function startsWith(text: string): RegExp {
  // A card without a line below its name is named by its name alone.
  return new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( ?, |$)`);
}

export function millCard(page: Page, name: string): Locator {
  return millCards(page).filter({
    has: page.getByRole('button', { name: startsWith(name) }),
  });
}

/** The button of a card, which opens and closes it. */
export function millCardButton(page: Page, name: string): Locator {
  return millCard(page, name).getByRole('button', { name: startsWith(name) });
}

/** The names of the cards on screen, from top to bottom. */
export async function millNames(page: Page): Promise<string[]> {
  // The title shows the name word by word, then the words only said.
  return millCards(page).evaluateAll((cards) =>
    cards.map((card) =>
      [...card.querySelectorAll('.title .first, .title .word')]
        .map((word) => word.textContent)
        .join(' '),
    ),
  );
}

/** The values of a card, by label: Brews, Last used, Last grind setting. */
/** The line below the name of a card, its parts as shown. */
export async function millSubline(card: Locator): Promise<string[]> {
  return card.evaluate((element) =>
    [...element.querySelectorAll('.sub .part')].map((part) =>
      (part.textContent ?? '').replace(/\s+/g, ' ').trim(),
    ),
  );
}

/** The values of an opened card: label and value per line. */
export async function millFacts(card: Locator): Promise<string[]> {
  return card.evaluate((element) =>
    [...element.querySelectorAll('.facts > div')].map((row) =>
      [...row.children]
        .map((part) => (part.textContent ?? '').trim())
        .join(': '),
    ),
  );
}

/** The last row of the list, "Archive · 1 grinder", there only while grinders are archived. */
export function archiveRow(page: Page): Locator {
  return page.getByRole('button', { name: /^Archive, \d+ grinders?$/ });
}

/** Opens a card, unless it is open. */
export async function openMillCard(page: Page, name: string): Promise<void> {
  const button = millCardButton(page, name);
  if ((await button.getAttribute('aria-expanded')) !== 'true') {
    await button.click();
  }
  await expect(button).toHaveAttribute('aria-expanded', 'true');
}

/** Opens the menu "…" of a grinder card. */
export async function openMillMenu(page: Page, name: string): Promise<void> {
  await openMillCard(page, name);
  await millCard(page, name)
    .getByRole('button', { name: `More actions for ${name}` })
    .click();
}

/** Opens the menu of a grinder card and picks an entry. */
export async function millAction(
  page: Page,
  name: string,
  action: string | RegExp,
): Promise<void> {
  await openMillMenu(page, name);
  await page
    .getByRole('menuitem', { name: action, exact: typeof action === 'string' })
    .click();
}

/** Picks a place of the bar of an opened card: "Edit", "Details" or "Restore". */
export async function millBarAction(
  page: Page,
  name: string,
  action: 'Edit' | 'Details' | 'Restore',
): Promise<void> {
  await openMillCard(page, name);
  await millCard(page, name)
    .getByRole('button', { name: action, exact: true })
    .click();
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

const CLICKS = { kind: 'clicks', step: 1, min: 0, max: 40, rc: false };

/**
 * The grinder data set with burrs on the hand grinder (clicks 0–40): the
 * base burrs "Original", "SSP" (installed, its two newest brews at 38 and
 * 40) and archived "Old".
 */
export function createBurrMillDataSet() {
  const data = createMillDataSet();
  const hand = data.MILL.find((mill) => mill.name === MILLS.hand)!;
  const uuid = hand.config.uuid;
  const at = hand.config.unix_timestamp;
  const handBrews = data.BREWS.filter((brew) => brew.mill === uuid).sort(
    (a, b) => b.config.unix_timestamp - a.config.unix_timestamp,
  );
  const ssp = new Map([
    [handBrews[0].config.uuid, '40'],
    [handBrews[1].config.uuid, '38'],
  ]);
  return {
    ...data,
    MILL: data.MILL.map((mill) =>
      mill === hand
        ? {
            ...mill,
            grind_scale: CLICKS,
            burrs: [
              {
                config: { uuid, unix_timestamp: at },
                name: 'Original',
                archived: false,
              },
              {
                config: { uuid: 'burr-ssp', unix_timestamp: at + 10 },
                name: 'SSP',
                archived: false,
                installed_at: at + 10,
              },
              {
                config: { uuid: 'burr-old', unix_timestamp: at + 5 },
                name: 'Old',
                archived: true,
              },
            ],
          }
        : mill,
    ),
    BREWS: data.BREWS.map((brew) =>
      ssp.has(brew.config.uuid)
        ? {
            ...brew,
            mill_burr: 'burr-ssp',
            grind_size: ssp.get(brew.config.uuid)!,
          }
        : brew,
    ),
  };
}
