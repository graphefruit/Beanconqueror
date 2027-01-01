import { expect, type Locator, type Page } from '@playwright/test';

import {
  createBeanDataSet,
  type BeanDataOptions,
  type BeanDataSet,
} from './bean-data';
import { BEAN_CHOOSER, brewBean, openAddBrew } from './brew-form';
import { mainNavItem } from './navigation';
import { seedDatabase } from './seed';
import { readStoredValue } from './stored-values';
import { BREW_TEST_START } from './test-start';
import { VIRTUAL_LIST, waitForScrollRest } from './virtual-list';

/**
 * Helpers for the bean list, the bean cards and the bean dialogs. Elements are located by role
 * and accessible name where the app gives them one.
 */

/** The time the bean tests set the browser clock to. */
export const BEAN_TEST_NOW = BREW_TEST_START;

/** A bean as the app stores it; only the fields the tests read. */
export interface StoredBean {
  name: string;
  roaster: string;
  note: string;
  weight: number;
  cost: number;
  rating: number;
  finished: boolean;
  favourite: boolean;
  beanMix: string;
  roast: string;
  roastingDate: string;
  frozenDate: string;
  unfrozenDate: string;
  frozenId: string;
  frozenGroupId: string;
  frozenStorageType: string;
  frozenNote: string;
  attachments: string[];
  bean_information: { country?: string; percentage?: number }[];
  config: {
    uuid: string;
    unix_timestamp: number;
    created_at?: number;
    updated_at?: number;
    rev?: number;
    updated_by?: string;
  };
}

/**
 * Starts the app as an installation that already holds the bean test data, with the browser
 * clock at `BEAN_TEST_NOW`, and shows the bean list. Returns the data the app started with.
 */
export async function startWithBeans(
  page: Page,
  options: Omit<BeanDataOptions, 'now'> = {},
): Promise<BeanDataSet> {
  const data = createBeanDataSet({ ...options, now: BEAN_TEST_NOW });
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, data);
  await page.goto('/');
  await openBeansTab(page);
  return data;
}

export async function openBeansTab(page: Page): Promise<void> {
  await mainNavItem(page, 'Beans').click();
  await expect(
    page.getByRole('button', { name: 'Add bean' }).filter({ visible: true }),
  ).toHaveCount(1);
}

/** The states of a bean the list shows: in stock, or ticked under "Filter" in the sheet. */
export type BeanState = 'Available' | 'Frozen' | 'Archive';

/** How many stored beans are in `state`; frozen counts only while not archived. */
export async function beanStateCount(
  page: Page,
  state: BeanState,
): Promise<number> {
  const beans = await storedBeans(page);
  return beans.filter((bean) => {
    const frozen = !!bean.frozenDate && !bean.unfrozenDate;
    if (bean.finished) {
      return state === 'Archive';
    }
    return state === (frozen ? 'Frozen' : 'Available');
  }).length;
}

/**
 * The name screen readers get for a tab shown as "Frozen ( 3 / 5 )": the
 * count in words instead of brackets and slash.
 */
export function tabName(shown: string): string {
  const match = /^(.*) \( (\d+)(?: \/ (\d+))? \)$/.exec(shown);
  if (!match) {
    throw new Error(`No tab with a count: ${shown}`);
  }
  const [, label, count, total] = match;
  return total === undefined
    ? `${label}, ${count} in total`
    : `${label}, ${count} of ${total} shown`;
}

/** The button that opens the sheet "Sort and filter" of the bean list. */
export function beanFilterButton(page: Page): Locator {
  return page
    .getByRole('button', { name: /^Sort and filter/ })
    .filter({ visible: true });
}

/**
 * Opens the sheet "Sort and filter". Ionic slots its content into the dialog,
 * so it is not found below the dialog's role; the page behind it is hidden
 * from the roles, so the page is the scope of the sheet.
 */
export async function openBeanFilter(page: Page): Promise<Page> {
  await beanFilterButton(page).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Sort and filter' }),
  ).toBeVisible();
  return page;
}

/** The box of each state under "Show" in the sheet "Sort and filter". */
const SHOW_BOXES: Record<BeanState, string> = {
  Available: 'In stock',
  Frozen: 'Frozen',
  Archive: 'Archived',
};

/**
 * Shows the beans of one state: only the box of `name` ticked under "Show" in the sheet "Sort and
 * filter", "Only favourites" not. The box of `name` is ticked first, as the last one ticked cannot
 * be unticked.
 */
export async function showBeanSegment(
  page: Page,
  name: BeanState,
): Promise<void> {
  const sheet = await openBeanFilter(page);
  const box = (label: string) =>
    sheet.getByRole('checkbox', { name: new RegExp(`^${label},`) });
  const wanted = box(SHOW_BOXES[name]);
  if ((await wanted.count()) > 0 && !(await wanted.isChecked())) {
    await wanted.click();
  }
  for (const label of [
    'Only favourites',
    'Only self-roasted',
    ...Object.values(SHOW_BOXES),
  ]) {
    const checkbox = box(label);
    if (
      label !== SHOW_BOXES[name] &&
      (await checkbox.count()) > 0 &&
      (await checkbox.isChecked())
    ) {
      await checkbox.click();
    }
  }
  await sheet.getByRole('button', { name: /^Show / }).click();
  await dialogsClosed(page);
}

/**
 * Selects a tab of a segment. Ionic layers the segment button over its inner tab, so the tap is
 * forced through to where a finger would land; during a transition it can get lost, so tap until
 * the tab is selected. A forced tap skips Playwright's check of what is under the finger: right
 * after typing further down, the dialog can still show that content where the tab will be, and
 * the tap moved a slider there instead. So it first waits until the tab itself is under the tap.
 */
export async function showTab(tab: Locator): Promise<void> {
  await expect(async () => {
    await tab.scrollIntoViewIfNeeded();
    expect(await tab.evaluate(isUnderItsCenter)).toBe(true);
    await tab.click({ force: true });
    await expect(tab).toHaveAttribute('aria-selected', 'true', {
      timeout: 1000,
    });
  }).toPass();
}

/**
 * Whether a tap on the middle of the element reaches the component it belongs to. The tab can sit
 * in the shadow root of the segment button while its label lies outside, so both are compared as
 * the page sees them, by their outermost host.
 */
function isUnderItsCenter(element: Element): boolean {
  const { x, y, width, height } = element.getBoundingClientRect();
  let host = element;
  while (host.getRootNode() instanceof ShadowRoot) {
    host = (host.getRootNode() as ShadowRoot).host;
  }
  const hit = document.elementFromPoint(x + width / 2, y + height / 2);
  return !!hit && (host.contains(hit) || hit.contains(host));
}

/** The list of the beans. */
export function beanList(page: Page): Locator {
  return page.locator(`beans ${VIRTUAL_LIST}`).filter({ visible: true });
}

/** The cards of the bean list on screen; the list renders the cards near the screen only. */
export function beanCards(page: Page): Locator {
  return page.locator('app-bean-card').filter({ visible: true });
}

/**
 * The card of the bean with this name: the button of its head is named by the name and, after a
 * comma, what the card shows. A frozen bag of several portions has one card, of its first.
 */
export function beanCard(page: Page, name: string): Locator {
  return beanCards(page).filter({ has: beanHeadOf(page, name) });
}

/**
 * The button of the head of a bean card, named by the name and what the card shows. Chrome puts
 * a space after the last word of the name, which is a box of its own (as on the mill cards).
 */
function beanHeadOf(scope: Page | Locator, name: string): Locator {
  return scope.getByRole('button', {
    name: new RegExp(`^${escapeRegExp(name)} ?(,|$)`),
  });
}

/**
 * Opens the first bean card from the keyboard and returns its "More actions" button, which only
 * an open card shows. On a phone turned sideways the tab bar covers the card.
 */
export async function openFirstBeanCard(page: Page): Promise<Locator> {
  const head = beanCards(page).first().getByRole('button').first();
  await head.focus();
  await page.keyboard.press('Enter');
  await expect(head).toHaveAttribute('aria-expanded', 'true');
  await waitForScrollRest(head);
  return beanCards(page)
    .first()
    .getByRole('button', { name: /^More actions for / });
}

/** The icons of the signs in the head of a bean card: "beanconqueror-nodo-snowflake", "beanconqueror-nodo-flame". */
export function beanCardSigns(card: Locator): Promise<string[]> {
  return card.evaluate((element) =>
    [...element.querySelectorAll('app-card-sign ion-icon')].map(
      (icon) => icon.getAttribute('name') ?? '',
    ),
  );
}

/** The symbols that lead the rest of the bag below the head of a bean card, e.g. a snowflake. */
export function beanRestSigns(card: Locator): Promise<string[]> {
  return card.evaluate((element) =>
    [...element.querySelectorAll('app-bean-rest ion-icon')].map(
      (icon) => icon.getAttribute('name') ?? '',
    ),
  );
}

/** How full each segment of the rest of the bag below the head of a bean card is drawn, 0–1. */
export function beanRestFills(card: Locator): Promise<number[]> {
  return card.evaluate((element) =>
    [...element.querySelectorAll<HTMLElement>('app-bean-rest .bars b')].map(
      (bar) => Number(bar.style.getPropertyValue('--fill')),
    ),
  );
}

/** The head of the card of `name`, which opens and closes it. */
export function beanCardHead(page: Page, name: string): Locator {
  return beanHeadOf(beanCard(page, name).first(), name);
}

/** The names on the cards on screen, from top to bottom. */
export async function beanNames(page: Page): Promise<string[]> {
  return beanCards(page)
    .locator('.title')
    .evaluateAll((titles) =>
      titles.map((title) =>
        [...title.querySelectorAll('.first, .word')]
          .map((word) => word.textContent ?? '')
          .join(' '),
      ),
    );
}

/**
 * The value a card shows below one of its labels ("Brews", "Consumed", "1. Country", …). Label
 * and value are plain texts in one cell.
 */
export function beanCardValue(card: Locator, label: string): Locator {
  return card
    .locator('ion-label.card-headline')
    .filter({ hasText: new RegExp(`^\\s*${escapeRegExp(label)}\\s*$`) })
    .locator('xpath=../ion-text');
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Types into the search field above the list and leaves the field. The list is filtered 750 ms
 * after the last key and once more when the field is left; a tap on a card right after typing
 * would hit the list while it is rebuilt.
 */
export async function searchBeans(page: Page, text: string): Promise<void> {
  const search = page.getByRole('searchbox').filter({ visible: true });
  await search.fill(text);
  await search.blur();
}

/**
 * Searches for a bean by its name and returns its card once it is the only one left. The list
 * only renders the cards near the screen and builds them anew while it scrolls, so a card
 * further down cannot be tapped reliably; the search brings it to the top.
 */
export async function findBean(page: Page, name: string): Promise<Locator> {
  await searchBeans(page, name);
  await expect(beanCards(page)).toHaveCount(1);
  const card = beanCard(page, name);
  await expect(card).toBeVisible();
  return card;
}

/**
 * Opens the sheet "More actions" of a bean card by its "…", of a frozen bag that of its first
 * portion, and picks an entry.
 */
export async function beanAction(
  page: Page,
  name: string,
  action: string,
): Promise<void> {
  const card = beanCard(page, name).first();
  const head = beanCardHead(page, name);
  if ((await head.getAttribute('aria-expanded')) !== 'true') {
    await head.click();
  }
  // The card of a frozen bag lists its portions, each with its own sheet.
  const portion = card.getByRole('list').getByRole('button').first();
  const more = card.getByRole('button', { name: /^More actions for / });
  await expect(portion.or(more)).toBeVisible();
  await ((await portion.count()) > 0 ? portion : more).click();
  await page.getByRole('menuitem', { name: action, exact: true }).click();
}

/** Picks a way to share a bean card from the choice "Share …" of its sheet. */
export async function beanShareAction(
  page: Page,
  name: string,
  way: 'Share as link' | 'Share as image' | 'Copy frozen id',
): Promise<void> {
  await beanAction(page, name, 'Share …');
  await expect(page.getByRole('dialog', { name: 'Share' })).toBeVisible();
  await page.getByRole('menuitem', { name: way, exact: true }).click();
}

/**
 * Holds a finger on a card for longer than a long press of the platform. The time passes on the
 * browser clock, which the bean tests install.
 */
export async function longPress(page: Page, card: Locator): Promise<void> {
  // Found by its place: once the sheet opens, the page behind it has no
  // roles, so a card found by its name is gone.
  const index = await card
    .first()
    .evaluate((one) =>
      [...document.querySelectorAll('app-bean-card')]
        .filter((each) => each.checkVisibility())
        .indexOf(one),
    );
  const target = beanCards(page).nth(index).locator('app-list-row').first();
  await target.dispatchEvent('touchstart');
  await page.clock.runFor(800);
  await target.dispatchEvent('touchend');
}

/**
 * Opens the bean chooser of a new brew. That of the older form keeps the sheets "Filter beans"
 * and "Sort beans" the bean list had before its sheet "Sort and filter".
 */
export async function openBeanChooser(page: Page): Promise<void> {
  await mainNavItem(page, 'Brews').click();
  await openAddBrew(page);
  // While the form is still settling a tap can get lost.
  await expect(async () => {
    await brewBean(page).dispatchEvent('click', undefined, { timeout: 2000 });
    await expect(page.locator(BEAN_CHOOSER)).toBeVisible({ timeout: 3000 });
  }).toPass();
}

/**
 * A text field of a bean dialog. Ionic's scroll assist briefly shows a disabled copy of a
 * focused input with the same name; the user only ever types into the enabled one.
 */
export function beanField(page: Page, name: string | RegExp): Locator {
  return page.getByRole('textbox', {
    name,
    exact: typeof name === 'string',
    disabled: false,
  });
}

/** A text field of the bean form that suggests the values of the stored beans. */
export function suggestionField(page: Page, name: string): Locator {
  return page.getByRole('combobox', { name, exact: true, disabled: false });
}

export async function openAddBean(page: Page): Promise<void> {
  await page
    .getByRole('button', { name: 'Add bean' })
    .filter({ visible: true })
    .click();
  // A trial click waits until the modal has finished sliding in.
  await page.getByRole('button', { name: 'Save' }).click({ trial: true });
}

/**
 * Closes the bean page with its "×", found in the head that names the page:
 * a mask above it or closing over it has a "Close" of its own.
 */
export async function closeBeanPage(page: Page): Promise<void> {
  await page
    .getByRole('banner')
    .filter({
      has: page.getByRole('heading', {
        level: 1,
        name: /^(Add|Edit) (green )?bean$/,
      }),
    })
    .getByRole('button', { name: 'Close' })
    .click();
}

/** Opens "More fields" of the bean page, where the fields switched off wait. */
export async function openMoreFields(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^More fields/ }).click();
}

/** Saves the bean dialog and waits until it is closed. */
export async function saveBean(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Save' }).click();
  await dialogsClosed(page);
}

/** The page behind the dialogs, where it or what it sits in is hidden from assistive technology. */
const HIDDEN_PAGE =
  'ion-app > ion-router-outlet:is([aria-hidden="true"], [inert]), ' +
  'ion-app:is([aria-hidden="true"], [inert])';

/**
 * Waits until no dialog, question or menu is open any more and the page behind them is back for
 * assistive technology, and with it for every locator by role.
 */
export async function dialogsClosed(page: Page): Promise<void> {
  await expect(
    page.locator('ion-modal, ion-alert, ion-action-sheet, ion-popover'),
  ).toHaveCount(0);
  await expect(page.locator(HIDDEN_PAGE)).toHaveCount(0);
}

/** Answers the question "Delete “name”?" asked before an entry without brews is deleted. */
export async function answerDeleteQuestion(
  page: Page,
  name: string,
  answer: 'Yes' | 'No',
): Promise<void> {
  await page
    .getByRole('alertdialog')
    .filter({ hasText: `Delete “${name}”?` })
    .getByRole('button', { name: answer })
    .click();
  await dialogsClosed(page);
}

/** The filter of a segment as the app stores it when nothing is filtered. */
export const NO_BEAN_FILTER = {
  favourite: false,
  rating: { upper: 5, lower: 0 },
  roast_range: { upper: 5, lower: 0 },
  bean_roasting_type: [],
  roastingDateStart: '',
  roastingDateEnd: '',
};

/** The stored filters of the bean list ("OPEN", "FROZEN", "ARCHIVED") or of the bean chooser. */
export async function storedBeanFilters(
  page: Page,
  key: 'bean_filter' | 'bean_filter_selection' = 'bean_filter',
): Promise<Record<string, unknown> | undefined> {
  const [settings] =
    (await readStoredValue<Record<string, Record<string, unknown>>[]>(
      page,
      'SETTINGS',
    )) ?? [];
  return settings?.[key];
}

export async function storedBeans(page: Page): Promise<StoredBean[]> {
  return (await readStoredValue<StoredBean[]>(page, 'BEANS')) ?? [];
}

/** The stored beans with this name. */
export async function storedBeansNamed(
  page: Page,
  name: string,
): Promise<StoredBean[]> {
  return (await storedBeans(page)).filter((bean) => bean.name === name);
}

/** The stored bean with this name; fails when there is none or more than one. */
export async function storedBean(
  page: Page,
  name: string,
): Promise<StoredBean> {
  const beans = await storedBeansNamed(page, name);
  if (beans.length !== 1) {
    throw new Error(
      `Expected one stored bean "${name}", found ${beans.length}`,
    );
  }
  return beans[0];
}

/** The bean of the data set with this name; for groups the first one. */
export function seededBean(
  data: BeanDataSet,
  name: string,
): BeanDataSet['BEANS'][number] {
  const bean = data.BEANS.find((entry) => entry.name === name);
  if (!bean) {
    throw new Error(`The data set has no bean "${name}"`);
  }
  return bean;
}

/**
 * The pieces of the shares line of a blend ("Shares 90 %", "10 % missing"), each as it is
 * read: the dots between them are hidden from screen readers.
 */
export function sharesPieces(page: Page): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return page
    .getByRole('status')
    .filter({ hasText: 'Shares' })
    .locator('app-pieces .piece');
}
