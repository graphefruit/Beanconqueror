import { expect, type Locator, type Page } from '@playwright/test';

import {
  BEANS,
  createBeanDataSet,
  type BeanDataSet,
  type BeanTestSettings,
} from './bean-data';
import { BEAN_TEST_NOW } from './beans';
import { localDateTime } from './local-time';
import { openTab } from './navigation';
import { seedDatabase } from './seed';
import { readStoredValue } from './stored-values';
import type {
  SyntheticBrew,
  SyntheticMill,
  SyntheticPreparation,
} from './synthetic-data';
import { VIRTUAL_LIST, waitForScrollRest } from './virtual-list';

/**
 * Data and helpers for the brew list. The beans are those of the bean tests; the brews are made
 * here, eight of them, so that every filter and every sort order of the list gives a different
 * order: five current brews and three archived ones, each archived for another reason (its bean,
 * its grinder or its preparation method is archived).
 */

const DAY_MS = 86_400_000;

/** The brews of the data set by what sets them apart; the values are their uuids. */
export const BREWS = {
  /** Newest, "Alpha Filter", V60, hand grinder, rated 4, a favourite with a note. */
  favourite: 'brew-0000-4000-8000-list00000001',
  /** "Äthiopien Natural", espresso machine, electric grinder, rated 2, best brew, profile "Lever". */
  best: 'brew-0000-4000-8000-list00000002',
  /** "Gamma Blend" (Ethiopia, Brazil, Colombia), V60, electric grinder, rated 5. */
  blend: 'brew-0000-4000-8000-list00000003',
  /** "Delta Minus", espresso machine, hand grinder, rated 3; made at the same second as the next. */
  sameTimeFirst: 'brew-0000-4000-8000-list00000004',
  /** "Alpha Filter", V60, hand grinder, rated 3; stored after the one above. */
  sameTimeSecond: 'brew-0000-4000-8000-list00000005',
  /** Of the archived bean "Iota Archiv". */
  archivedBean: 'brew-0000-4000-8000-list00000006',
  /** Of the archived grinder; "Alpha Filter", best brew of that bean. */
  archivedMill: 'brew-0000-4000-8000-list00000007',
  /** Of the archived preparation method. */
  archivedPreparation: 'brew-0000-4000-8000-list00000008',
} as const;

export type BrewName = keyof typeof BREWS;

export const BREW_NOTE = 'Fruity and sweet';
export const PRESSURE_PROFILE = 'Lever';

export const BREW_MILLS = {
  hand: 'Hand grinder',
  electric: 'Electric grinder',
  archived: 'Zassenhaus',
} as const;

export const BREW_PREPARATIONS = {
  v60: 'V60',
  espresso: 'Espresso machine',
  archived: 'French press',
} as const;

export interface BrewFilterSettings {
  mill: string[];
  bean: string[];
  method_of_preparation: string[];
  method_of_preparation_tools: string[];
  water: string[];
  favourite: boolean;
  best_brew: boolean;
  chart_data: boolean;
  profiles: string[];
  rating: { upper: number; lower: number };
}

export interface BrewSortSettings {
  sort_after: string;
  sort_order: string;
}

interface Segments<T> {
  OPEN: T;
  ARCHIVED: T;
}

export interface BrewListTestSettings extends BeanTestSettings {
  show_archived_brews: boolean;
  best_brew: boolean;
  fast_brew_repeat: boolean;
  brew_filter: Segments<BrewFilterSettings>;
  brew_sort: Segments<BrewSortSettings>;
  brew_collapsed: Segments<boolean>;
}

export type BrewListDataSet = Omit<BeanDataSet, 'SETTINGS'> & {
  SETTINGS: BrewListTestSettings[];
};

/** The filter of a new installation (`Settings.GET_BREW_FILTER`), with changes. */
export function brewFilter(
  values: Partial<BrewFilterSettings> = {},
): BrewFilterSettings {
  return {
    mill: [],
    bean: [],
    method_of_preparation: [],
    method_of_preparation_tools: [],
    water: [],
    favourite: false,
    best_brew: false,
    chart_data: false,
    profiles: [],
    rating: { upper: 5, lower: -1 },
    ...values,
  };
}

/** The same filter for the current and the archived brews. */
export function brewFilters(
  values: Partial<BrewFilterSettings> = {},
): Segments<BrewFilterSettings> {
  return { OPEN: brewFilter(values), ARCHIVED: brewFilter(values) };
}

export function brewSorts(
  sort_after: string,
  sort_order: string,
): Segments<BrewSortSettings> {
  return {
    OPEN: { sort_after, sort_order },
    ARCHIVED: { sort_after, sort_order },
  };
}

function entryUuid(kind: string, index: number): string {
  return `${kind}-0000-4000-8000-list${String(index).padStart(8, '0')}`;
}

export function createBrewListDataSet(
  settings: Partial<BrewListTestSettings> = {},
): BrewListDataSet {
  const base = createBeanDataSet({ now: BEAN_TEST_NOW });
  const beanUuid = (name: string) =>
    base.BEANS.find((bean) => bean.name === name)!.config.uuid;

  const [millTemplate] = base.MILL;
  const mill = (
    index: number,
    name: string,
    finished = false,
  ): SyntheticMill => ({
    ...millTemplate,
    name,
    finished,
    config: { ...millTemplate.config, uuid: entryUuid('mill', index) },
  });
  const mills = {
    hand: mill(1, BREW_MILLS.hand),
    electric: mill(2, BREW_MILLS.electric),
    archived: mill(3, BREW_MILLS.archived, true),
  };

  const [preparationTemplate] = base.PREPARATION;
  const preparation = (
    index: number,
    name: string,
    values: Partial<SyntheticPreparation> = {},
  ): SyntheticPreparation => ({
    ...preparationTemplate,
    name,
    config: {
      ...preparationTemplate.config,
      uuid: entryUuid('preparation', index),
    },
    ...values,
  });
  const preparations = {
    v60: preparation(1, BREW_PREPARATIONS.v60),
    espresso: preparation(2, BREW_PREPARATIONS.espresso, {
      style_type: 'ESPRESSO',
    }),
    archived: preparation(3, BREW_PREPARATIONS.archived, {
      style_type: 'FULL_IMMERSION',
      finished: true,
    }),
  };

  const [template] = base.BREWS;
  const brew = (
    name: BrewName,
    days: number,
    bean: string,
    values: Partial<SyntheticBrew> = {},
  ): SyntheticBrew => {
    const created = Math.floor(
      (BEAN_TEST_NOW.getTime() - days * DAY_MS) / 1000,
    );
    return {
      ...template,
      bean: beanUuid(bean),
      method_of_preparation: preparations.v60.config.uuid,
      mill: mills.hand.config.uuid,
      grind_weight: 15,
      rating: 0,
      config: {
        ...template.config,
        uuid: BREWS[name],
        unix_timestamp: created,
        created_at: created * 1000,
      },
      ...values,
    };
  };

  return {
    ...base,
    // In this order in the storage; the order decides between brews of the same sort value.
    BREWS: [
      brew('favourite', 1, BEANS.alpha, {
        rating: 4,
        favourite: true,
        note: BREW_NOTE,
      }),
      brew('best', 2, BEANS.ethiopia, {
        method_of_preparation: preparations.espresso.config.uuid,
        mill: mills.electric.config.uuid,
        rating: 2,
        best_brew: true,
        pressure_profile: PRESSURE_PROFILE,
      }),
      brew('blend', 3, BEANS.blend, {
        mill: mills.electric.config.uuid,
        rating: 5,
      }),
      brew('sameTimeFirst', 4, BEANS.overused, {
        method_of_preparation: preparations.espresso.config.uuid,
        rating: 3,
      }),
      brew('sameTimeSecond', 4, BEANS.alpha, { rating: 3 }),
      brew('archivedBean', 5, BEANS.archived),
      brew('archivedMill', 6, BEANS.alpha, {
        mill: mills.archived.config.uuid,
        best_brew: true,
      }),
      brew('archivedPreparation', 7, BEANS.ethiopia, {
        method_of_preparation: preparations.archived.config.uuid,
      }),
    ],
    MILL: Object.values(mills),
    PREPARATION: Object.values(preparations),
    SETTINGS: [
      {
        ...base.SETTINGS[0],
        show_archived_brews: true,
        best_brew: true,
        fast_brew_repeat: true,
        brew_filter: brewFilters(),
        brew_sort: brewSorts('BREW_DATE', 'DESCENDING'),
        brew_collapsed: { OPEN: false, ARCHIVED: false },
        ...settings,
      },
    ],
  };
}

/**
 * Starts the app as an installation that holds `data`, with the browser clock at
 * `BEAN_TEST_NOW`, and shows the brew list.
 */
export async function startWithBrews(
  page: Page,
  data: object = createBrewListDataSet(),
): Promise<void> {
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, data);
  await page.goto('/');
  await openTab(page, 'Brews');
}

/** The list of the brews. */
export function brewList(page: Page): Locator {
  return page.locator(`brew ${VIRTUAL_LIST}`).filter({ visible: true });
}

/**
 * The rows of the cards that are rendered, not the rows of the archive; the
 * list renders only those near the screen.
 */
export function brewCards(page: Page): Locator {
  return brewList(page)
    .getByRole('listitem')
    .filter({ has: page.locator(BREW_CARD) });
}

/** The row of the list that holds the card of `name`, with the heads of its day. */
export function brewRow(page: Page, name: BrewName): Locator {
  return brewCards(page).filter({
    has: page.locator(`${BREW_CARD}[data-brew="${BREWS[name]}"]`),
  });
}

/** A brew card; the rows of the archive have none. */
const BREW_CARD = 'app-brew-card';

/**
 * A sheet: its dialog role sits in the shadow root of ion-modal, so a locator
 * below the dialog would not find the slotted content.
 */
const SHEET = 'ion-modal';

/** The card of the brew `uuid`. */
export function brewCardOf(
  page: Page,
  uuid: string | null | undefined,
): Locator {
  return page.locator(`brew app-brew-card[data-brew="${uuid}"]`);
}

export function brewCard(page: Page, name: BrewName): Locator {
  return brewCardOf(page, BREWS[name]);
}

/** The button of a card that opens and closes it: its first. */
export function brewCardHead(card: Locator): Locator {
  return card.getByRole('button').first();
}

/** Opens a closed card by its head: only then show the heart and the buttons. */
export async function openBrewCard(card: Locator): Promise<void> {
  const head = brewCardHead(card);
  if ((await head.getAttribute('aria-expanded')) !== 'true') {
    await head.click();
  }
  await expect(head).toHaveAttribute('aria-expanded', 'true');
  await waitForScrollRest(head);
}

/** The heart of an opened card, the first button of its bar. */
export function brewCardHeart(card: Locator): Locator {
  return card.getByRole('button', { name: /^Favourite, / });
}

/** The uuid of the brew of a card or of its row. */
export function brewUuidOf(card: Locator): Promise<string | null> {
  return card.evaluate(
    (element) =>
      (element.matches('app-brew-card')
        ? element
        : element.querySelector('app-brew-card')
      )?.getAttribute('data-brew') ?? null,
  );
}

/** The rendered cards from top to bottom, by their names in `BREWS`. */
export async function shownBrews(page: Page): Promise<string[]> {
  const names = new Map<string, string>(
    Object.entries(BREWS).map(([name, uuid]) => [uuid, name]),
  );
  const uuids = await brewCards(page).evaluateAll((rows) =>
    rows.map(
      (row) =>
        row.querySelector('app-brew-card')?.getAttribute('data-brew') ?? '',
    ),
  );
  return uuids.map((uuid) => names.get(uuid) ?? uuid);
}

/** Opens the sheet "More actions" of a card: "…" of the opened card. */
export async function openCardSheet(card: Locator): Promise<void> {
  const more = card.getByRole('button', { name: /^More actions for / });
  if (!(await more.isVisible())) {
    await brewCardHead(card).click();
  }
  // The graph of an opened card draws late and pushes "…" down while it is
  // scrolled to; on a slow runner the click can land beside it. Click again
  // until the sheet is there.
  const sheet = card.page().getByRole('menuitem').first();
  // A sheet opened before is closed first.
  await expect(sheet).toBeHidden();
  await expect(async () => {
    if (!(await sheet.isVisible())) {
      await more.click();
    }
    await expect(sheet).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 10_000 });
}

/** Opens the menu of a brew card. */
export async function openBrewMenu(page: Page, name: BrewName): Promise<void> {
  await openCardSheet(brewCard(page, name));
}

/** Opens the menu of a brew card and picks an entry. */
export async function brewCardAction(
  page: Page,
  name: BrewName,
  action: string,
): Promise<void> {
  await openBrewMenu(page, name);
  await page.getByRole('menuitem', { name: action, exact: true }).click();
}

/** The one button of the list head that sorts and filters. */
export function brewFilterButton(page: Page): Locator {
  return page
    .getByRole('button', { name: /^Sort and filter/ })
    .filter({ visible: true });
}

/** The page of the brews, also while another page is still on its way out. */
export function brewPage(page: Page): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return page.locator('brew');
}

/** The search of the brews. */
export function brewSearch(page: Page): Locator {
  return page.getByRole('searchbox', { name: 'Search brews' });
}

/**
 * The sheet "Sort and filter". Ionic slots the content of a sheet into its
 * dialog, so it is not found below the dialog's role: the sheet is its
 * overlay element with that heading.
 */
export function brewFilterSheet(page: Page): Locator {
  return sheetWithHeading(page, 'Sort and filter');
}

/** The open sheet whose level-1 heading is `name`. */
export function sheetWithHeading(page: Page, name: string): Locator {
  return page.locator(SHEET).filter({
    has: page.getByRole('heading', { level: 1, name, exact: true }),
  });
}

/**
 * Opens the sheet "Sort and filter", unless it is open, and in it the sheet
 * of the property `title` ("Water", "Grinder" …).
 */
export async function openBrewProperty(
  page: Page,
  title: string,
): Promise<void> {
  if (!(await brewFilterSheet(page).isVisible())) {
    await brewFilterButton(page).click();
  }
  await brewPropertyRow(page, title).click();
}

/** The sheet of a property, by its title ("Grinder"), over "Sort and filter". */
export function brewPropertySheet(page: Page, title: string): Locator {
  return sheetWithHeading(page, title);
}

/** The row of a property in the sheet "Sort and filter": "Grinder, All". */
export function brewPropertyRow(page: Page, title: string): Locator {
  return brewFilterSheet(page).getByRole('button', {
    name: new RegExp(`^${title}, `),
  });
}

/** The card of the one stored brew with a graph. */
export async function brewCardWithGraph(page: Page): Promise<Locator> {
  const brew = (await storedBrews(page)).find((one) => !!one.flow_profile);
  return brewCardOf(page, brew?.config.uuid);
}

/** Opens the sheet of the brew with a graph and picks an entry. */
export async function graphBrewAction(
  page: Page,
  action: string,
): Promise<void> {
  await openCardSheet(await brewCardWithGraph(page));
  await page.getByRole('menuitem', { name: action, exact: true }).click();
}

export async function storedBrews(page: Page): Promise<SyntheticBrew[]> {
  return (await readStoredValue<SyntheticBrew[]>(page, 'BREWS')) ?? [];
}

export async function storedBrew(
  page: Page,
  name: BrewName,
): Promise<SyntheticBrew | undefined> {
  return (await storedBrews(page)).find(
    (brew) => brew.config.uuid === BREWS[name],
  );
}

/** The labels of the values a brew card shows closed, or opened below (`extra`). */
export function brewCardLabels(
  card: Locator,
  extra = false,
): Promise<string[]> {
  return card
    .locator(
      extra
        ? '[bqExtra] .bq-card-value-label'
        : '[bqValues] .bq-card-value-label',
    )
    .evaluateAll((labels) =>
      labels
        // A pair of the recipe or its parts: only one shows at a width.
        .filter((label) => (label as HTMLElement).offsetParent !== null)
        .map(
          (label) =>
            (
              label.querySelector('[aria-hidden="true"]') ?? label
            ).textContent?.trim() ?? '',
        ),
    );
}

/** The line of a compact brew card below its title, as shown; '' without. */
export function brewCardLine(card: Locator): Promise<string> {
  return card.evaluate((element) =>
    (
      element.querySelector('app-brew-line [aria-hidden="true"]')
        ?.textContent ?? ''
    )
      .replace(/\s+/g, ' ')
      .trim(),
  );
}

/**
 * The rows of the brew cards in the dialog that lists the brews of one entry
 * ("Show brews"); the page behind the dialog is hidden.
 */
export function associatedBrewCards(page: Page): Locator {
  return page.getByRole('listitem').filter({ has: page.locator(BREW_CARD) });
}

/**
 * The heads of the days in that dialog, newest first: each named by its
 * date, after "Today" or "Yesterday" for those days.
 */
export function associatedBrewDays(page: Page): Locator {
  return page.getByRole('listitem').getByRole('heading', { level: 3 });
}

/** The name of the head of the day of `at`, as `associatedBrewDays` shows it. */
export function dayHeadName(at: string): RegExp {
  const date = localDateTime(at).slice(0, 10).replaceAll('.', '\\.');
  return new RegExp(`(^|, )${date}$`);
}
