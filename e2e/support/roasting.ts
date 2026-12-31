import { expect, type Locator, type Page } from '@playwright/test';

import {
  BEANS,
  createBeanDataSet,
  PORTION_GROUP_ID,
  type BeanDataSet,
} from './bean-data';
import { BEAN_TEST_NOW, type StoredBean } from './beans';
import {
  cardAction,
  cardFacts,
  cardSubline,
  listCard,
  listCardButton,
  listCards,
  listNames,
  openListCard,
} from './list-cards';
import { openFromProfile, profileHub, showProfileHub } from './profile';
import { seedDatabase } from './seed';
import { readStoredValue } from './stored-values';
import type { SyntheticBeanInformation } from './synthetic-data';
import { waitForScrollRest } from './virtual-list';

/**
 * Data and helpers for the tests of the roasting section: its roasting machines and green beans.
 * The data set is the one of the bean tests, with some of its beans roasted from the green beans
 * below on the machines below.
 */

export const MACHINES = {
  /** Never used, with a note of two lines; first in the stored order. */
  gene: 'Gene Café',
  /** Roasted "Alpha Filter" (250 g) and "Gamma Blend" (1000 g). */
  aillio: 'Aillio Bullet',
  /** Never used, without a note. */
  ikawa: 'Ikawa Home',
  /** Archived; roasted "Iota Archiv". */
  behmor: 'Behmor',
} as const;

export const GENE_NOTE = 'Bought used\nnew chaff collector';

export const GREEN_BEANS = {
  /** Added first; no buy date, no cost, no rating, nothing roasted from it. */
  ethiopia: 'Ethiopia Guji',
  /** Added second, bought 10 days ago; the frozen portions of "Zeta" were roasted from it. */
  kenya: 'Kenya AA',
  /** Added last, bought 30 days ago, rated 4; "Alpha Filter" and "Gamma Blend" come from it. */
  brazil: 'Brazil Cerrado',
  /** Archived. */
  sumatra: 'Sumatra Mandheling',
} as const;

/** `src/classes/roasting-machine/roasting-machine.ts`. */
export interface StoredRoastingMachine {
  name: string;
  note: string;
  finished: boolean;
  attachments: string[];
  config: StoredBean['config'];
}

/** `src/classes/green-bean/green-bean.ts`. */
export interface StoredGreenBean {
  name: string;
  note: string;
  date: string;
  config: StoredBean['config'];
  aromatics: string;
  weight: number;
  finished: boolean;
  cost: number;
  attachments: string[];
  cupping_points: string;
  decaffeinated: boolean;
  url: string;
  ean_article_number: string;
  rating: number;
  bean_information: SyntheticBeanInformation[];
}

export interface RoastingTestSettings {
  show_roasting_section: boolean;
  show_archived_mills: boolean;
  show_archived_roasting_machines?: boolean;
  show_archived_green_beans: boolean;
  green_bean_sort?: Record<
    'OPEN' | 'ARCHIVED',
    { sort_after: string; sort_order: string }
  >;
}

export type RoastingDataSet = Omit<
  BeanDataSet,
  'SETTINGS' | 'GREEN_BEANS' | 'ROASTING_MACHINES'
> & {
  SETTINGS: (BeanDataSet['SETTINGS'][number] & RoastingTestSettings)[];
  GREEN_BEANS: StoredGreenBean[];
  ROASTING_MACHINES: StoredRoastingMachine[];
};

const DAY_MS = 86_400_000;

function uuid(kind: string, index: number): string {
  return `${kind}-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

export function createRoastingDataSet(
  settings: Partial<RoastingTestSettings> = {},
): RoastingDataSet {
  const base = createBeanDataSet({ now: BEAN_TEST_NOW });
  const now = BEAN_TEST_NOW.getTime();
  const daysAgo = (days: number) => new Date(now - days * DAY_MS).toISOString();
  const config = (kind: string, index: number) => {
    const created = Math.floor((now - 200 * DAY_MS) / 1000) + index;
    return {
      uuid: uuid(kind, index),
      unix_timestamp: created,
      created_at: created * 1000,
      updated_at: 0,
      rev: 0,
      updated_by: '',
    };
  };

  const machine = (
    index: number,
    name: string,
    values: Partial<StoredRoastingMachine> = {},
  ): StoredRoastingMachine => ({
    name,
    note: '',
    finished: false,
    attachments: [],
    config: config('roaster', index),
    ...values,
  });
  const gene = machine(1, MACHINES.gene, { note: GENE_NOTE });
  const aillio = machine(2, MACHINES.aillio);
  const ikawa = machine(3, MACHINES.ikawa);
  const behmor = machine(4, MACHINES.behmor, { finished: true });

  const greenBean = (
    index: number,
    name: string,
    values: Partial<StoredGreenBean> = {},
  ): StoredGreenBean => ({
    name,
    note: '',
    date: '',
    config: config('green', index),
    aromatics: '',
    weight: 1000,
    finished: false,
    cost: 0,
    attachments: [],
    cupping_points: '',
    decaffeinated: false,
    url: '',
    ean_article_number: '',
    rating: 0,
    bean_information: [],
    ...values,
  });
  const origin = (country: string): SyntheticBeanInformation => ({
    country,
    region: '',
    farm: '',
    farmer: '',
    elevation: '',
    harvest_time: '',
    variety: '',
    processing: '',
    certification: '',
    percentage: 100,
    purchasing_price: 0,
    fob_price: 0,
  });
  const ethiopia = greenBean(1, GREEN_BEANS.ethiopia, {
    aromatics: 'Jasmine',
  });
  const kenya = greenBean(2, GREEN_BEANS.kenya, {
    date: daysAgo(10),
    cost: 30,
    weight: 2000,
    bean_information: [origin('Kenya')],
  });
  const brazil = greenBean(3, GREEN_BEANS.brazil, {
    date: daysAgo(30),
    cost: 45,
    weight: 5000,
    rating: 4,
    aromatics: 'Nutty',
    note: 'Natural\nfrom the cooperative',
    cupping_points: '86',
    url: 'https://example.com/brazil',
    ean_article_number: '4006381333931',
    bean_information: [origin('Brazil')],
  });
  const sumatra = greenBean(4, GREEN_BEANS.sumatra, {
    finished: true,
    date: daysAgo(90),
  });

  const roasted = (
    bean: BeanDataSet['BEANS'][number],
    roasterMachine: string,
    greenBeanUuid: string,
    greenBeanWeight: number,
  ) => ({
    ...bean,
    bean_roast_information: {
      ...bean.bean_roast_information,
      roaster_machine: roasterMachine,
      bean_uuid: greenBeanUuid,
      green_bean_weight: greenBeanWeight,
    },
  });
  const beans = base.BEANS.map((bean) => {
    if (bean.name === BEANS.alpha) {
      return roasted(bean, aillio.config.uuid, brazil.config.uuid, 300);
    }
    if (bean.name === BEANS.blend) {
      return roasted(bean, aillio.config.uuid, brazil.config.uuid, 1200);
    }
    if (bean.name === BEANS.archived) {
      return roasted(bean, behmor.config.uuid, '', 0);
    }
    if (bean.frozenGroupId === PORTION_GROUP_ID) {
      return roasted(bean, '', kenya.config.uuid, 100);
    }
    return bean;
  });

  return {
    ...base,
    BEANS: beans,
    GREEN_BEANS: [ethiopia, kenya, brazil, sumatra],
    ROASTING_MACHINES: [gene, aillio, ikawa, behmor],
    SETTINGS: [
      {
        ...base.SETTINGS[0],
        show_roasting_section: true,
        show_archived_mills: true,
        show_archived_green_beans: true,
        ...settings,
      },
    ],
  };
}

/**
 * Starts the app as an installation that holds the roasting data set, with the browser clock at
 * `BEAN_TEST_NOW`, and shows the green coffee list, opened from the profile.
 */
export async function startWithGreenBeans(
  page: Page,
  data: object = createRoastingDataSet(),
): Promise<void> {
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, data);
  await page.goto('/');
  await openFromProfile(page, 'Green beans');
  await expect(
    page.getByRole('button', { name: 'Add green bean' }),
  ).toBeVisible();
}

/**
 * Starts the app as an installation that holds the roasting data set, with the browser clock at
 * `BEAN_TEST_NOW`, and shows the roasting machines from the profile.
 */
export async function startWithRoastingMachines(
  page: Page,
  data: object = createRoastingDataSet(),
): Promise<void> {
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, data);
  await page.goto('/');
  await openRoastingMachinePage(page);
}

/** The row of the profile that leads to the roasting machines. */
export async function openRoastingMachinePage(page: Page): Promise<void> {
  await showProfileHub(page);
  await profileHub(page)
    .getByRole('button', { name: /^Roasting machines/i })
    .click();
  await expect(
    page.getByRole('button', { name: 'Add roasting machine' }),
  ).toBeVisible();
}

// Roasting machines ----------------------------------------------------------------------------

/** The cards of the machine list, as every equipment list has them. */
export const machineCards = listCards;
export const machineCard = listCard;
export const machineCardButton = listCardButton;
export const machineNames = listNames;
export const machineSubline = cardSubline;
export const machineFacts = cardFacts;
export const openMachineCard = openListCard;
export const machineAction = cardAction;

/** The last row of the list, "Archive · 1 roasting machine", there only while machines are archived. */
export function machineArchiveRow(page: Page): Locator {
  return page.getByRole('button', {
    name: /^Archive, \d+ roasting machines?$/,
  });
}

/** The page of a machine, not the list left open below it in the stack. */
export function machineDetailPage(page: Page): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return page.locator('app-roasting-machine-detail-page');
}

/** The page "Roasts" with every roast of a green bean or a machine. */
export function roastHistoryPage(page: Page): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return page.locator('app-roast-history-page');
}

/** The rows of a roast history: the green bean and the line below it as said. */
export function roastRows(scope: Locator): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return scope.locator('app-roast-rows ion-item.roast');
}

/**
 * A dialog of the machines by its title. Ionic puts the content into the
 * dialog through a slot, so it is found by its element: the dialog role sits
 * in the shadow root and holds none of the content.
 */
export function machineDialog(page: Page, title: string): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return page.locator('ion-modal').filter({
    has: page.getByRole('heading', { level: 1, name: title, exact: true }),
  });
}

/** The sheet that chooses the machine of a roast. */
export function machinePickSheet(page: Page): Locator {
  return machineDialog(page, 'Choose roasting machine');
}

/** Opens the menu of a card ("More actions for …") of the green bean page. */
export async function openCardMenu(card: Locator, name: string): Promise<void> {
  await card.getByRole('button', { name: `More actions for ${name}` }).click();
}

/** The entries of the menu of a card, which is closed again. */
export async function menuEntries(
  page: Page,
  card: Locator,
  name: string,
): Promise<string[]> {
  await openCardMenu(card, name);
  const entries = page.getByRole('menuitem');
  await expect(entries.first()).toBeVisible();
  const texts = await entries.allInnerTexts();
  await page.keyboard.press('Escape');
  await expect(page.locator('ion-modal')).toHaveCount(0);
  return texts.map((entry) => entry.trim());
}

/** A text field of a dialog; Ionic's scroll assist briefly shows a disabled copy of it. */
export function textField(page: Page, name: string | RegExp): Locator {
  return page.getByRole('textbox', {
    name,
    exact: typeof name === 'string',
    disabled: false,
  });
}

/** What a bean stores about its roast; only the fields the tests read. */
export interface StoredRoast {
  roaster_machine: string;
  bean_uuid: string;
  green_bean_weight: number;
  roast_length: number;
}

/** The stored beans with this name, with their roast and their origins. */
export async function storedRoastedBeans(
  page: Page,
  name: string,
): Promise<(StoredBean & { bean_roast_information: StoredRoast })[]> {
  const beans =
    (await readStoredValue<
      (StoredBean & { bean_roast_information: StoredRoast })[]
    >(page, 'BEANS')) ?? [];
  return beans.filter((bean) => bean.name === name);
}

export async function storedMachines(
  page: Page,
): Promise<StoredRoastingMachine[]> {
  return (
    (await readStoredValue<StoredRoastingMachine[]>(
      page,
      'ROASTING_MACHINES',
    )) ?? []
  );
}

export async function storedMachine(
  page: Page,
  name: string,
): Promise<StoredRoastingMachine | undefined> {
  return (await storedMachines(page)).find((machine) => machine.name === name);
}

// Green beans ----------------------------------------------------------------------------------

/** The cards of the green coffee list. A card has no role of its own, so it is found by its element. */
export function greenBeanCards(page: Page): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return page.locator('app-green-bean-card').filter({ visible: true });
}

/** The head button of a card: named by the green bean and what follows the name. */
function cardHead(page: Page, name: string): Locator {
  return page.getByRole('button', {
    name: new RegExp(`^${escapeRegExp(name)} ?(,|$)`),
  });
}

export function greenBeanCard(page: Page, name: string): Locator {
  return greenBeanCards(page).filter({ has: cardHead(page, name) });
}

/** The names of the cards on screen, from top to bottom. */
export async function greenBeanNames(page: Page): Promise<string[]> {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return greenBeanCards(page)
    .locator('.title')
    .evaluateAll((titles) =>
      titles.map((title) =>
        [...title.childNodes]
          .filter((node) =>
            node instanceof HTMLElement
              ? !node.classList.contains('visually-hidden')
              : node.nodeType === Node.TEXT_NODE,
          )
          .map((node) => node.textContent)
          .join('')
          .trim(),
      ),
    );
}

/** Opens the card of a green bean, so its buttons show. */
export async function openGreenBeanCard(
  page: Page,
  name: string,
): Promise<Locator> {
  const card = greenBeanCard(page, name);
  const head = card.locator(cardHead(page, name)).first();
  if ((await head.getAttribute('aria-expanded')) !== 'true') {
    await head.click();
  }
  await expect(head).toHaveAttribute('aria-expanded', 'true');
  await waitForScrollRest(head);
  return card;
}

/** The roast mask; Ionic puts its content into the dialog through a slot. */
export function roastMask(page: Page): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return page.locator('ion-modal').filter({
    has: page.getByRole('heading', { level: 1, name: /^(Roast|Edit roast)$/ }),
  });
}

/**
 * The pieces of the head of the roast mask ("Brazil Cerrado", "green bean", "3,500 g left"),
 * each as it is read: the dots between them are hidden from screen readers.
 */
export function roastHeadPieces(page: Page): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return roastMask(page).locator('.head-line app-pieces .piece');
}

/** The sheet before deleting a green bean; Ionic puts its content into the dialog through a slot. */
export function deleteSheet(page: Page): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return page.locator('app-delete-sheet');
}

/** Opens the card of a green bean and picks an entry of its sheet "More actions". */
export async function greenBeanAction(
  page: Page,
  name: string,
  action: string,
): Promise<void> {
  const card = await openGreenBeanCard(page, name);
  await openCardMenu(card, name);
  await page.getByRole('menuitem', { name: action, exact: true }).click();
}

export async function storedGreenBeans(page: Page): Promise<StoredGreenBean[]> {
  return (await readStoredValue<StoredGreenBean[]>(page, 'GREEN_BEANS')) ?? [];
}

export async function storedGreenBean(
  page: Page,
  name: string,
): Promise<StoredGreenBean | undefined> {
  return (await storedGreenBeans(page)).find((bean) => bean.name === name);
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
