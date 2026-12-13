import { expect, type Locator, type Page } from '@playwright/test';

import { mainNavItem, openTab } from './navigation';
import { openFromProfile, settingsGroupPage } from './profile';

/**
 * Helpers for the "Add brew" / "Edit brew" form and the brew parameter
 * settings. Everything is located by role and accessible name so the
 * characterization tests survive a rebuild of the brew form.
 */

/**
 * Fixed start time for tests that freeze the clock before `page.goto`: 9:00
 * in the time zone the tests run the browser in, whatever zone the machine
 * that runs them is in.
 */
export const BREW_TEST_START = new Date('2026-03-01T09:00:00+01:00');

/**
 * A text field of the brew form; one that suggests earlier values is a
 * combobox. Ionic's scroll assist briefly shows a disabled copy of a focused
 * input with the same name; the user only ever types into the enabled one.
 */
export function brewField(page: Page, name: string | RegExp): Locator {
  const field = { name, exact: typeof name === 'string', disabled: false };
  return page.getByRole('textbox', field).or(page.getByRole('combobox', field));
}

/** Types a value and leaves the field, which is when numbers are normalized. */
export async function fillBrewField(
  page: Page,
  name: string | RegExp,
  value: string,
): Promise<void> {
  const field = brewField(page, name);
  await field.fill(value);
  await field.blur();
}

/** The vessel of the brew: one row, "Vessel, <name>, <weight>", that opens its chooser. */
export function vesselField(page: Page): Locator {
  return page.getByRole('button', { name: /^Vessel, / });
}

/** "Amount of water" carries the live brew ratio in its accessible name. */
export const WATER = /^Amount of water/;
/** For espresso methods the ratio moves to "Beverage quantity". */
export const BEVERAGE = /^Beverage quantity/;

/**
 * Every tab page has its own "Add brew". While the router still leaves the
 * previous tab, both are on screen; tap once only one is left.
 */
export async function tapAddBrew(page: Page): Promise<void> {
  const add = page
    .getByRole('button', { name: 'Add brew' })
    .filter({ visible: true });
  await expect(add).toHaveCount(1);
  await add.click();
}

export async function openAddBrew(page: Page): Promise<void> {
  await tapAddBrew(page);
  // A trial click waits until the modal has finished sliding in.
  await page.getByRole('button', { name: 'Save' }).click({ trial: true });
  await expect(brewField(page, 'Creation Date')).toBeVisible();
}

export async function saveBrew(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

/** Leaves the brew form by its head (the form has no "Cancel" at its foot). */
export async function leaveBrewForm(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Back', exact: true }).last().click();
}

/**
 * Picks an entry in one of the brew form's choosers (preparation method, bean,
 * grinder). Ionic layers the select's visible wrapper over its inner button,
 * so the click is dispatched on the button itself: a click by coordinates can
 * land on a neighbouring field (e.g. a time picker) while the form still
 * scrolls after typing, and keyboard Enter is sometimes swallowed while the
 * form is still settling.
 */
export async function chooseInBrewSelect(
  page: Page,
  label: string,
  option: string,
): Promise<void> {
  const select = page.getByRole('button', {
    name: new RegExp(`^${label}, `),
  });
  const radio = page.getByRole('radio', { name: new RegExp(`^${option}\\b`) });
  // While the form is still settling a tap can get lost; tap again only while
  // the select can still be reached, i.e. no chooser covers the form.
  await expect(async () => {
    if (await select.isVisible()) {
      await select.dispatchEvent('click');
    }
    await expect(radio).toBeVisible({ timeout: 5000 });
  }).toPass({ timeout: 20_000 });
  await radio.click();
  // The grinder chooser takes a row at once; the others wait for "Choose".
  const choose = page.getByRole('button', { name: 'Choose', exact: true });
  if (await choose.isVisible()) {
    await choose.click();
  }
  await expect(
    page.getByRole('button', { name: `${label}, ${option}` }),
  ).toBeVisible();
  // While the chooser slides away it keeps the focus: what is typed into the
  // form then is lost. Ionic slots the chooser into its dialog, so the dialog
  // holds no radio to filter by, and the modal stays after the dialog role
  // has left the accessibility tree: the wait is for the modal element.
  await expect(
    // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
    page.locator('ion-modal').filter({
      has: page.getByRole('radio', {
        name: new RegExp(`^${option}\\b`),
        includeHidden: true,
      }),
    }),
  ).toHaveCount(0);
}

/**
 * The dialog on top, for aria snapshots. The brew action sheet can still be in
 * the page while the dialog it opened is shown. Ionic projects modal content
 * into the dialog through a slot, so locators cannot be chained below it; the
 * page behind a modal is hidden from the accessibility tree, so page-level
 * locators find the modal's content.
 */
export function topDialog(page: Page): Locator {
  return page.getByRole('dialog').last();
}

/** The brew cards of the Brews tab (the page's main region). */
export function brewList(page: Page): Locator {
  return page.locator('brew').getByRole('main');
}

/** Opens the action sheet of the n-th brew card in the current list. */
export async function brewAction(
  page: Page,
  action: string,
  index = 0,
): Promise<void> {
  await page
    .getByRole('button', { name: /^More actions for the brew of / })
    .nth(index)
    .click();
  await page.getByRole('menuitem', { name: action, exact: true }).click();
}

/**
 * Adds a preparation method from the built-in list ("Espresso Machine",
 * "French Press", …), each a button named after the method.
 */
export async function addPreparationMethod(
  page: Page,
  type: string,
): Promise<void> {
  await mainNavItem(page, 'Profile').click();
  await page.getByRole('button', { name: /^Preparations/ }).click();
  await page.getByRole('button', { name: 'Add preparation' }).click();
  await page.getByRole('button', { name: type, exact: true }).click();
  // The brew tests start from the fields of the template.
  await page.getByRole('radio', { name: /^As template/ }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await showBrewsTab(page);
}

/**
 * Opens one page of "Brewing Parameters" (the row "Brew fields" of the group
 * Brewing) from the profile. The entries are
 * clickable cards without a button or link role, so they are found by text.
 */
export async function openBrewParameterPage(
  page: Page,
  entry:
    | 'Manage parameters'
    | 'Sort parameters'
    | 'Define default parameters'
    | 'Define repeat parameters',
): Promise<void> {
  await openFromProfile(page, 'Brew fields');
  await page.getByText(entry, { exact: true }).click();
  await expect(
    page.getByRole('banner').filter({ hasText: entry }),
  ).toBeVisible();
}

/**
 * On "Sort parameters", drags the row `label` above the row `above` with its
 * drag handle, which is hidden from screen readers (their users move rows
 * with the move buttons instead), so it is found by its element.
 */
export async function dragParameterAbove(
  page: Page,
  label: string,
  above: string,
): Promise<void> {
  const row = (text: string) =>
    // eslint-disable-next-line playwright/no-raw-locators -- the sort rows have no role of their own
    page.locator('ion-item').filter({
      has: page.getByText(text, { exact: true }),
    });
  // eslint-disable-next-line playwright/no-raw-locators -- the handle is hidden from screen readers
  const handle = row(label).locator('ion-reorder');
  const target = row(above);
  const top = async (locator: Locator) => (await locator.boundingBox())!.y;

  // hover() waits until the page transition has settled. On a short screen
  // (iPhone) bringing the handle into view could scroll the target above
  // the screen, where no pointer reaches it: the target goes to the top.
  await target.hover();
  await target.evaluate((element) => element.scrollIntoView());
  await handle.hover();
  const from = (await handle.boundingBox())!;
  const to = (await target.boundingBox())!;
  expect(to.y, `${above} is on screen`).toBeGreaterThanOrEqual(0);
  const x = from.x + from.width / 2;
  const startY = from.y + from.height / 2;
  // Drop above the target row, which the group clamps to the first position.
  const endY = to.y - 20;
  await page.mouse.move(x, startY);
  await page.mouse.down();
  const steps = 12;
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(x, startY + ((endY - startY) * i) / steps);
  }
  // Ionic applies moves once per frame; release only after the row has
  // visibly passed the target, or the drop lands one row too low.
  await expect(async () => {
    expect(await top(row(label))).toBeLessThan(await top(target));
  }).toPass();
  await page.mouse.up();
}

/**
 * Leaves a brew parameter page and returns to the brew list through the
 * profile.
 */
export async function backToBrews(page: Page): Promise<void> {
  // The parameter page below stays in the page with its own back button; the
  // page on top comes last.
  await page.getByRole('button', { name: 'Back', exact: true }).last().click();
  await page
    .getByRole('banner')
    .filter({ hasText: 'Brewing Parameters' })
    .getByRole('button', { name: 'Back', exact: true })
    .click();
  // The parameters open from the settings group Brewing; back to the hub, so
  // the Profile tab shows the hub again.
  await expect(page).toHaveURL(/\/home\/profile\/settings\/bruehen$/);
  // The parameter page may still be leaving; its banner also says "Brewing".
  await settingsGroupPage(page)
    .getByRole('banner')
    .getByRole('button', { name: 'Back', exact: true })
    .click();
  await expect(page).toHaveURL(/\/home\/profile$/);
  await showBrewsTab(page);
}

/**
 * Switches to the Brews tab and waits until the previous tab page, which may
 * have its own add and brew option buttons, is hidden again.
 */
export async function showBrewsTab(page: Page): Promise<void> {
  await openTab(page, 'Brews');
  await expect(
    page.getByRole('button', { name: 'Add brew' }).filter({ visible: true }),
  ).toHaveCount(1);
}

/** Sets or clears a parameter checkbox or switch; the label starts with the parameter name. */
export async function setParameter(
  page: Page,
  name: string,
  checked: boolean,
  role: 'checkbox' | 'switch' = 'checkbox',
): Promise<void> {
  const box = page.getByRole(role, {
    name: new RegExp(`^${escapeRegExp(name)}`),
  });
  // A click during the page transition can get lost; click until it sticks.
  await expect(async () => {
    if ((await box.getAttribute('aria-checked')) !== String(checked)) {
      await box.click();
    }
    await expect(box).toHaveAttribute('aria-checked', String(checked), {
      timeout: 1000,
    });
  }).toPass();
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
