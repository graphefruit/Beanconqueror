import { expect, type Locator, type Page } from '@playwright/test';

import { BEANS, createBeanDataSet, type BeanDataSet } from './bean-data';
import { BEAN_TEST_NOW, dialogsClosed } from './beans';
import { detailBarButton } from './details';
import { sheetEntryNames } from './list-cards';
import { openFromProfile } from './profile';
import { seedDatabase } from './seed';
import { readStoredValue } from './stored-values';
import type {
  SyntheticBrew,
  SyntheticPreparation,
  SyntheticPreparationTool,
} from './synthetic-data';
import { waitForScrollRest } from './virtual-list';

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
  await openFromProfile(page, 'Preparations');
  await expect(
    page.getByRole('button', { name: 'Add preparation' }),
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
      name: new RegExp(`^${escaped(name)} ?(,|$)`),
    }),
  });
}

/** The button that opens and closes the card of `name`: the first of the card. */
export function preparationCardHead(page: Page, name: string): Locator {
  return preparationCard(page, name).getByRole('button').first();
}

/** The names of the cards on screen, from top to bottom. */
export async function preparationNames(page: Page): Promise<string[]> {
  // The title shows the name word by word, then the words only said.
  return preparationCards(page).evaluateAll((cards) =>
    cards.map((card) =>
      [...card.querySelectorAll('.title .first, .title .word')]
        .map((word) => word.textContent)
        .join(' '),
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
  await waitForScrollRest(head);
}

/** Shows the archive through the row at the end of the current methods. */
export async function showPreparationArchive(page: Page): Promise<void> {
  await page
    .getByRole('button', { name: /^Archive, \d+ preparations?$/ })
    .click();
  await expect(
    page.getByRole('button', { name: 'Archive, remove filter' }),
  ).toBeVisible();
}

/** Back to the current methods from the archive, by its chip. */
export async function leavePreparationArchive(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Archive, remove filter' }).click();
}

/**
 * Opens the sheet "Sort and filter". Ionic slots its content into the dialog,
 * so it is not found below the dialog's role; the page behind it is hidden
 * from the roles, so the page is the scope of the sheet.
 */
export async function openPreparationFilter(page: Page): Promise<Page> {
  await page.getByRole('button', { name: /^Sort and filter/ }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Sort and filter' }),
  ).toBeVisible();
  return page;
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

/** Opens the detail of a method by "All details" in the sheet of its card. */
export async function openPreparationDetail(
  page: Page,
  name: string,
): Promise<void> {
  await preparationAction(page, name, 'All details');
  // The action starts as the sheet slides out; until it is gone its title is
  // a second heading of the name.
  await dialogsClosed(page);
}

/** The detail page of a method, as a page or as a modal over a brew. */
export function preparationDetailPage(page: Page): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return page.locator('app-preparation-detail-page');
}

/** Back from the detail page to the list of the methods. */
export async function leavePreparationDetail(page: Page): Promise<void> {
  await detailBarButton(page, 'Back', preparationDetailPage(page)).click();
  await expect(page).toHaveURL(/\/home\/profile\/preparations$/);
}

/** Opens a row of the detail page of a method: "Fields", "Connect machine" … */
export async function openPreparationDetailRow(
  page: Page,
  name: string,
  row: RegExp,
): Promise<void> {
  await openPreparationDetail(page, name);
  // The bar names the kind (level 1); the name of the method heads the page below it.
  await expect(
    preparationDetailPage(page).getByRole('heading', { level: 2, name }),
  ).toBeVisible();
  await page.getByRole('button', { name: row }).click();
}

/** The entries of the menu of a card. */
export async function preparationMenuEntries(
  page: Page,
  name: string,
): Promise<string[]> {
  await openPreparationMenu(page, name);
  const names = await sheetEntryNames(page);
  await page.keyboard.press('Escape');
  await dialogsClosed(page);
  return names;
}

/** A text field of a preparation dialog; see `beanField` for the disabled copy. */
export function preparationField(page: Page, name: string | RegExp): Locator {
  return page.getByRole('textbox', {
    name,
    exact: typeof name === 'string',
    disabled: false,
  });
}

/**
 * A dialog by the title it shows. Ionic puts the content of a dialog into it
 * through a slot, so the dialog is found by its element.
 */
export function dialogTitled(page: Page, title: string | RegExp): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- see above
  const dialogs = page.locator('ion-modal');
  return dialogs.filter({
    has: page.getByRole('heading', { level: 1, name: title }),
  });
}

/** The one form for adding, editing and duplicating a method. */
export function preparationForm(page: Page): Locator {
  return dialogTitled(page, /^(New preparation|Edit preparation)$/);
}

/** The name field of the form. */
export function formName(page: Page): Locator {
  return preparationForm(page).getByRole('textbox', { name: 'Name' });
}

/** The chips of the accessories in the form, without the add chip; a pressed one ends in "✓". */
export async function toolChips(page: Page): Promise<string[]> {
  // No group of their own (the heading names them): the toggle buttons of the form.
  const chips = preparationForm(page).getByRole('button');
  const all = await chips.evaluateAll((buttons) =>
    buttons.map((chip) => ({
      name: chip.textContent?.trim() ?? '',
      pressed: chip.getAttribute('aria-pressed'),
    })),
  );
  return all
    .filter((chip) => chip.pressed !== null)
    .map((chip) => (chip.pressed === 'true' ? `${chip.name} ✓` : chip.name));
}

/** The suggested accessories above the chips, as a screen reader names them. */
export async function toolSuggestions(page: Page): Promise<string[]> {
  return preparationForm(page)
    .getByRole('group', { name: /^Suggestions for / })
    .getByRole('button')
    .evaluateAll((buttons) =>
      buttons.map((button) => button.getAttribute('aria-label') ?? ''),
    );
}

/** Adds a new accessory in the form through its sheet. */
export async function addToolInForm(page: Page, name: string): Promise<void> {
  await preparationForm(page)
    .getByRole('button', { name: 'Add accessory' })
    .click();
  const sheet = dialogTitled(page, 'Accessories');
  await sheet.getByText('New accessory').click();
  await sheet.getByRole('textbox', { name: 'New accessory' }).fill(name);
  await sheet.getByRole('button', { name: 'Add', exact: true }).click();
  // The focus stays in the sheet, on the row of the value just added.
  await expect(sheet.getByRole('checkbox', { name })).toBeFocused();
  await sheet.getByRole('button', { name: 'Done' }).click();
  await expect(sheet).toHaveCount(0);
}

/** The accessories of the page of accessories, as their rows name them: "Paper, 2 brews". */
export async function pageTools(page: Page): Promise<string[]> {
  const rows = dialogTitled(page, 'Accessories').getByRole('button', {
    name: /, edit$/,
  });
  return (
    await rows.evaluateAll((all) =>
      all.map((row) => row.getAttribute('aria-label') ?? ''),
    )
  ).map((label) => label.replace(/, edit$/, ''));
}

/** Opens the form of a stored method from its card. */
export async function openEditForm(page: Page, name: string): Promise<void> {
  await preparationAction(page, name, 'Edit');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Edit preparation' }),
  ).toBeVisible();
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
