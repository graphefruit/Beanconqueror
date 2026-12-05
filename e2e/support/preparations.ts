import { expect, type Locator, type Page } from '@playwright/test';

import { BEANS, createBeanDataSet, type BeanDataSet } from './bean-data';
import { BEAN_TEST_NOW, dialogsClosed } from './beans';
import { openFromProfile } from './profile';
import { seedDatabase } from './seed';
import { readStoredValue } from './stored-values';
import type {
  SyntheticBrew,
  SyntheticPreparation,
  SyntheticPreparationTool,
} from './synthetic-data';

/**
 * Data and helpers for the tests of the preparation methods. The data set is the one of the bean
 * tests with four methods instead of one. Their stored order, their names and their types sort
 * three different ways, so each order the page knows (none, by name, by type) and the one of the
 * brew filter (by language) shows another list.
 */

export const PREPARATIONS = {
  /** Stored first; most brews, two current tools and an archived one. */
  v60: 'V60',
  /** An espresso machine with a note; the latest brew. */
  espresso: 'Espresso machine',
  /** A method of its own, never used, with custom parameters. */
  jebena: 'Äthiopische Jebena',
  /** Archived, with one old brew. */
  archived: 'Chemex',
} as const;

export const TOOLS = {
  paper: 'Paper filter',
  metal: 'Metal filter',
  /** Archived. */
  cloth: 'Cloth filter',
} as const;

export const ESPRESSO_NOTE = 'Dialed in\nfor dark roasts';

export interface PreparationTestSettings {
  show_archived_preparations: boolean;
  preparation_sort?: Record<
    'OPEN' | 'ARCHIVED',
    { sort_after: string; sort_order: string }
  >;
  manage_parameters?: Record<string, boolean>;
}

export type PreparationDataSet = Omit<BeanDataSet, 'SETTINGS'> & {
  SETTINGS: (BeanDataSet['SETTINGS'][number] & PreparationTestSettings)[];
};

export function preparationUuid(index: number): string {
  return `prep-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

export function toolUuid(index: number): string {
  return `tool-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

export function createPreparationDataSet(
  settings: Partial<PreparationTestSettings> = {},
): PreparationDataSet {
  const base = createBeanDataSet({ now: BEAN_TEST_NOW });
  const [template] = base.PREPARATION;
  const preparation = (
    index: number,
    name: string,
    values: Partial<SyntheticPreparation> = {},
  ): SyntheticPreparation => ({
    ...template,
    name,
    note: '',
    finished: false,
    use_custom_parameters: false,
    tools: [],
    attachments: [],
    config: {
      ...template.config,
      uuid: preparationUuid(index),
      unix_timestamp: template.config.unix_timestamp + index,
    },
    ...values,
  });
  const tool = (
    index: number,
    name: string,
    archived = false,
  ): SyntheticPreparationTool => ({
    name,
    archived,
    config: {
      uuid: toolUuid(index),
      unix_timestamp: template.config.unix_timestamp + index,
    },
  });
  const [paper, metal, cloth] = [
    tool(1, TOOLS.paper),
    tool(2, TOOLS.metal),
    tool(3, TOOLS.cloth, true),
  ];
  const v60 = preparation(1, PREPARATIONS.v60, {
    type: 'V60',
    style_type: 'POUR OVER',
    tools: [paper, metal, cloth],
  });
  const espresso = preparation(2, PREPARATIONS.espresso, {
    type: 'PORTAFILTER',
    style_type: 'ESPRESSO',
    note: ESPRESSO_NOTE,
  });
  const jebena = preparation(3, PREPARATIONS.jebena, {
    type: 'CUSTOM_PREPARATION',
    style_type: 'FULL_IMMERSION',
    use_custom_parameters: true,
  });
  const archived = preparation(4, PREPARATIONS.archived, {
    type: 'CHEMEX',
    style_type: 'POUR OVER',
    finished: true,
  });

  const archivedBean = base.BEANS.find((bean) => bean.name === BEANS.archived)!
    .config.uuid;
  const byAge = [...base.BREWS].sort(
    (a, b) => b.config.unix_timestamp - a.config.unix_timestamp,
  );
  const latest = byAge[0];
  // The three brews of "Delta Minus", 6, 5 and 4 days old.
  const withTools: Record<string, string[]> = {
    [byAge[2].config.uuid]: [cloth.config.uuid],
    [byAge[3].config.uuid]: [paper.config.uuid, metal.config.uuid],
    [byAge[4].config.uuid]: [paper.config.uuid],
  };
  const brews = base.BREWS.map((brew): SyntheticBrew => {
    const quantities = { brew_quantity: 250, brew_beverage_quantity: 0 };
    if (brew === latest) {
      return {
        ...brew,
        method_of_preparation: espresso.config.uuid,
        brew_quantity: 0,
        brew_beverage_quantity: 36,
      };
    }
    if (brew.bean === archivedBean) {
      return {
        ...brew,
        ...quantities,
        method_of_preparation: archived.config.uuid,
      };
    }
    return {
      ...brew,
      ...quantities,
      method_of_preparation: v60.config.uuid,
      method_of_preparation_tools: withTools[brew.config.uuid] ?? [],
    };
  });

  return {
    ...base,
    BREWS: brews,
    PREPARATION: [v60, espresso, jebena, archived],
    SETTINGS: [
      { ...base.SETTINGS[0], show_archived_preparations: true, ...settings },
    ],
  };
}

/** The data set with the preparation tools shown in the brew form. */
export function createPreparationDataSetWithTools(): PreparationDataSet {
  return createPreparationDataSet({
    manage_parameters: { method_of_preparation_tool: true },
  });
}

export function seededPreparation(
  data: PreparationDataSet,
  name: string,
): SyntheticPreparation {
  const found = data.PREPARATION.find((entry) => entry.name === name);
  if (!found) {
    throw new Error(`No preparation method "${name}" in the data set`);
  }
  return found;
}

/**
 * Starts the app as an installation that holds the data set, with the browser clock at
 * `BEAN_TEST_NOW`, and shows the page of the preparation methods.
 */
export async function startWithPreparations(
  page: Page,
  data: object = createPreparationDataSet(),
): Promise<void> {
  await startAppWith(page, data);
  await openPreparationPage(page);
}

/** Starts the app as an installation that holds the data set and stays on the start page. */
export async function startAppWith(
  page: Page,
  data: object = createPreparationDataSet(),
): Promise<void> {
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, data);
  await page.goto('/');
}

export async function openPreparationPage(page: Page): Promise<void> {
  await openFromProfile(page, 'Preparation methods');
  await expect(
    page.getByRole('button', { name: 'Add preparation method' }),
  ).toBeVisible();
}

/** The cards of the page, found by their element. */
export function preparationCards(page: Page): Locator {
  return page.locator('app-preparation-card').filter({ visible: true });
}

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** The card of `name`: its head is one button named by the name and its values. */
export function preparationCard(page: Page, name: string): Locator {
  return preparationCards(page).filter({
    has: page.getByRole('button', {
      name: new RegExp(`^${escaped(name)}(,|$)`),
    }),
  });
}

/** The button that opens and closes the card of `name`: the first of the card. */
export function preparationCardHead(page: Page, name: string): Locator {
  return preparationCard(page, name).getByRole('button').first();
}

/** The names of the cards on screen, from top to bottom. */
export async function preparationNames(page: Page): Promise<string[]> {
  return preparationCards(page).evaluateAll((cards) =>
    cards.map((card) =>
      (card.querySelector('.title')?.firstChild?.textContent ?? '').trim(),
    ),
  );
}

/** Opens the card of `name`, unless it is open. */
export async function openPreparationCard(
  page: Page,
  name: string,
): Promise<void> {
  const head = preparationCardHead(page, name);
  if ((await head.getAttribute('aria-expanded')) !== 'true') {
    await head.click();
  }
  await expect(head).toHaveAttribute('aria-expanded', 'true');
}

/** Shows the archive through the row at the end of the current methods. */
export async function showPreparationArchive(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^Archive, \d+ methods?$/ }).click();
  await expect(
    page.getByRole('button', { name: 'Archive, remove filter' }),
  ).toBeVisible();
}

/** Back to the current methods from the archive, by its chip. */
export async function leavePreparationArchive(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Archive, remove filter' }).click();
}

/** The sheet "Sort and filter". */
export function preparationFilterSheet(page: Page): Locator {
  return page.getByRole('dialog').filter({
    has: page.getByRole('heading', { level: 1, name: 'Sort and filter' }),
  });
}

export async function openPreparationFilter(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: /^Sort and filter/ }).click();
  const sheet = preparationFilterSheet(page);
  await expect(
    sheet.getByRole('heading', { level: 1, name: 'Sort and filter' }),
  ).toBeVisible();
  return sheet;
}

/** Opens the menu of a card by its bar. */
export async function openPreparationMenu(
  page: Page,
  name: string,
): Promise<void> {
  await openPreparationCard(page, name);
  await preparationCard(page, name)
    .getByRole('button', { name: `More actions for ${name}` })
    .click();
}

/** Opens the menu of a card and picks an entry. */
export async function preparationAction(
  page: Page,
  name: string,
  action: string | RegExp,
): Promise<void> {
  await openPreparationMenu(page, name);
  await page
    .getByRole('menuitem', { name: action, exact: typeof action === 'string' })
    .click();
}

/** Opens the detail of a method by "All details" of its card. */
export async function openPreparationDetail(
  page: Page,
  name: string,
): Promise<void> {
  await openPreparationCard(page, name);
  await preparationCard(page, name)
    .getByRole('button', { name: 'All details' })
    .click();
}

/** The entries of the menu of a card. */
export async function preparationMenuEntries(
  page: Page,
  name: string,
): Promise<string[]> {
  await openPreparationMenu(page, name);
  const entries = page.getByRole('menuitem');
  await expect(entries.first()).toBeVisible();
  const texts = await entries.allInnerTexts();
  await page.keyboard.press('Escape');
  await dialogsClosed(page);
  return texts.map((entry) => entry.trim());
}

/** A text field of a preparation dialog; see `beanField` for the disabled copy. */
export function preparationField(page: Page, name: string | RegExp): Locator {
  return page.getByRole('textbox', {
    name,
    exact: typeof name === 'string',
    disabled: false,
  });
}

/** The field for the name of the next tool; it is named after its label "Preparation tools". */
export function toolField(page: Page): Locator {
  return preparationField(page, 'Preparation tools');
}

/** The chips of the tools in a preparation dialog, from left to right. */
export async function toolChips(page: Page, scope: string): Promise<string[]> {
  return (await page.locator(`${scope} ion-chip`).allInnerTexts()).map((chip) =>
    chip.trim(),
  );
}

export async function storedPreparations(
  page: Page,
): Promise<SyntheticPreparation[]> {
  return (
    (await readStoredValue<SyntheticPreparation[]>(page, 'PREPARATION')) ?? []
  );
}

export async function storedPreparation(
  page: Page,
  name: string,
): Promise<SyntheticPreparation | undefined> {
  return (await storedPreparations(page)).find((entry) => entry.name === name);
}

export interface StoredPreparationSettings {
  preparation_sort: Record<
    'OPEN' | 'ARCHIVED',
    { sort_after: string; sort_order: string }
  >;
  brew_filter: Record<
    'OPEN' | 'ARCHIVED',
    { method_of_preparation: string[]; method_of_preparation_tools: string[] }
  >;
}

export async function storedPreparationSettings(
  page: Page,
): Promise<StoredPreparationSettings> {
  const [settings] =
    (await readStoredValue<StoredPreparationSettings[]>(page, 'SETTINGS')) ??
    [];
  return settings;
}
