import { expect, type Locator, type Page } from '@playwright/test';

import { settle } from './axe';
import { FORM_NAMES } from './brew-form-names';
import { brewCards, openCardSheet } from './brew-list';
import { mainNavItem, openTab } from './navigation';
import { openFromProfile, settingsGroupPage } from './profile';

/**
 * Helpers for the "New brew" / "Edit brew" form and the brew parameter
 * settings. Everything is located by role and accessible name so the
 * characterization tests survive a rebuild of the brew form.
 */

export { BREW_TEST_START } from './test-start';

/**
 * The brew form by its markup, for the performance and device specs: they look
 * for it in the page itself on every frame (`waitUntilSettled`), where no
 * locator works.
 */
export const BREW_FORM = FORM_NAMES.markup;

/**
 * `part` of the brew form once no other dialog (a chooser, the live view) lies
 * over it.
 */
export function uncovered(part: string): string {
  return `body:not(:has(ion-modal ~ ion-modal)) ${part}`;
}

/**
 * A text field of the brew form; one that suggests earlier values is a
 * combobox. Ionic's scroll assist briefly shows a disabled copy of a focused
 * input with the same name; the user only ever types into the enabled one.
 */
export function brewField(page: Page, name: string | RegExp): Locator {
  const isWhole = typeof name === 'string';
  const field = {
    name: isWhole ? (FORM_NAMES.fields[name] ?? name) : name,
    exact: isWhole,
    disabled: false,
  };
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

/** The method of the brew, which opens its chooser, once it is `name`. */
export function brewMethod(page: Page, name: string): Locator {
  return page.getByRole('button', {
    name: FORM_NAMES.method(name),
    exact: true,
  });
}

/** The bean of the brew, which opens its chooser. */
export function brewBean(page: Page): Locator {
  const { place, key } = FORM_NAMES.bean;
  return page.locator(place).getByRole('button', { name: key }).first();
}

/** The chooser of the bean by its markup, for the page itself. */
export const BEAN_CHOOSER = FORM_NAMES.bean.chooser;

/** The name of the bean in a row of that chooser. */
export async function beanOfRow(row: Locator): Promise<string> {
  return (await row.locator(FORM_NAMES.bean.name).textContent())!.trim();
}

/** Chooses the bean of a row that has been tapped, where the tap alone does not. */
export async function takeTappedBean(row: Locator): Promise<void> {
  const { then } = FORM_NAMES.bean;
  if (then) {
    await expect(row.getByRole('radio')).toBeChecked();
    await row.page().getByRole('button', { name: then, exact: true }).click();
  }
  await expect(row.page().locator(BEAN_CHOOSER)).toHaveCount(0);
}

/** "Amount of water" carries the live brew ratio in its accessible name. */
export const WATER = /^Amount of water/;
/** For espresso methods the ratio moves to "Beverage quantity". */
export const BEVERAGE = /^Beverage quantity/;

/**
 * Every tab page has its own "New brew". While the router still leaves the
 * previous tab, both are on screen; tap once only one is left.
 */
export async function tapAddBrew(page: Page): Promise<void> {
  const add = page
    .getByRole('button', { name: 'New brew' })
    .filter({ visible: true });
  await expect(add).toHaveCount(1);
  await add.click();
}

export async function openAddBrew(page: Page): Promise<void> {
  await tapAddBrew(page);
  await expectBrewFormOpen(page);
}

/**
 * Waits until the form of a new or a stored brew can be used: it has come in,
 * its bar offers what comes next, and it has filled itself in.
 */
export async function expectBrewFormOpen(page: Page): Promise<void> {
  // A trial click waits until the modal has finished sliding in.
  await page
    .getByRole('button', { name: 'Save', exact: true })
    .click({ trial: true });
  const main = mainBrewButton(page);
  await expect(main).toBeVisible();
  // The form builds its fields a few per frame, and nothing says which one is
  // the last. That of a stored brew says that it is busy with its values.
  await main.evaluate(async (button) => {
    const form = button.closest('.ion-page')!;
    const parts = () => form.getElementsByTagName('*').length;
    const isBusy = () => form.querySelector('[aria-busy="true"]') !== null;
    const nextStep = () =>
      new Promise((resolve) => {
        requestAnimationFrame(() =>
          requestAnimationFrame(() => setTimeout(resolve)),
        );
      });
    let before: number;
    do {
      before = parts();
      await nextStep();
    } while (parts() !== before || isBusy());
  });
}

/** The bar "Brewing" at the foot of the form, and of the live view while that lies over it. */
export function brewBar(page: Page): Locator {
  return page.getByRole('region', { name: 'Brewing' });
}

/** What the bar offers as the next step, its last button. */
export function mainBrewButton(page: Page): Locator {
  return brewBar(page).getByRole('button').last();
}

export function startButton(page: Page): Locator {
  return page.getByRole('button', { name: 'Start timer', exact: true });
}

/** "Done · 0:24", there while the brew runs. */
export function doneButton(page: Page): Locator {
  return page.getByRole('button', { name: /^Done\b/ });
}

/** There once the brew has stopped. */
export function resumeButton(page: Page): Locator {
  return page.getByRole('button', { name: 'Resume timer', exact: true });
}

/** Opens the live view from the form. */
export function liveViewButton(page: Page): Locator {
  return page.getByRole('button', { name: FORM_NAMES.live, exact: true });
}

/** The way from the live view back into the form, there only while the live view is open. */
export function backToBrewButton(page: Page): Locator {
  return page.getByRole('button', { name: 'Back to the brew', exact: true });
}

/** Starts the brew and waits until it runs, before a test moves the time. */
export async function startBrew(page: Page): Promise<void> {
  await startButton(page).click();
  await expectBrewRuns(page);
}

/** Ends the brew with "Done", which leads from the live view back into the form. */
export async function finishBrew(page: Page): Promise<void> {
  await doneButton(page).click();
  await expect(backToBrewButton(page)).toHaveCount(0);
  await expect(resumeButton(page)).toBeVisible();
}

/** Lets a stopped brew go on. */
/**
 * The shot ends while somebody is busy elsewhere in the form, as with a scale or a machine that ends
 * it: no tap takes the focus away. The readings of a browser never end a shot.
 */
export async function endShotByItself(page: Page): Promise<void> {
  await doneButton(page).evaluate((button: HTMLElement) => button.click());
}

export async function resumeBrew(page: Page): Promise<void> {
  await resumeButton(page).click();
  await expectBrewRuns(page);
}

async function expectBrewRuns(page: Page): Promise<void> {
  // While a live view comes in with the brew, the form still has the button, too.
  await expect(doneButton(page).first()).toBeVisible();
}

/** Takes the time of the brew back, and what was recorded of it. */
export async function resetBrew(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Reset timer', exact: true }).click();
  await expect(startButton(page)).toBeVisible();
}

/**
 * Opens the live view from the form and waits until it lies over that: only
 * then a button that both have is found once.
 */
export async function openLiveView(page: Page): Promise<void> {
  await liveViewButton(page).click();
  await expect(backToBrewButton(page)).toBeVisible();
}

/** Goes back into the form; a brew that runs goes on there. */
export async function leaveLiveView(page: Page): Promise<void> {
  await backToBrewButton(page).click();
  await expect(backToBrewButton(page)).toHaveCount(0);
}

export async function saveBrew(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

/** Leaves the brew form by its head (the form has no "Cancel" at its foot). */
export async function leaveBrewForm(page: Page): Promise<void> {
  await page
    .getByRole('button', { name: FORM_NAMES.leave, exact: true })
    .last()
    .click();
}

/** A field of the brew form that opens a chooser: "Grinder, <name>". */
export function brewSelect(page: Page, label: string): Locator {
  return page.getByRole('button', { name: new RegExp(`^${label}, `) });
}

/**
 * Opens the chooser of a field of the brew form (preparation method, bean,
 * grinder) with `option` ready to be taken: the returned locator is the tap
 * that puts it into the form. Ionic layers the select's visible wrapper over
 * its inner button, so the click is dispatched on the button itself: a click
 * by coordinates can land on a neighbouring field (e.g. a time picker) while
 * the form still scrolls after typing, and keyboard Enter is sometimes
 * swallowed while the form is still settling.
 */
export async function openBrewSelect(
  page: Page,
  label: string,
  option: string,
): Promise<Locator> {
  const select = brewSelect(page, label);
  const radio = page.getByRole('radio', { name: new RegExp(`^${option}\\b`) });
  // While the form is still settling a tap can get lost; tap again only while
  // the select can still be reached, i.e. no chooser covers the form.
  await expect(async () => {
    if (await select.isVisible()) {
      await select.dispatchEvent('click');
    }
    await expect(radio).toBeVisible({ timeout: 5000 });
  }).toPass({ timeout: 20_000 });
  // A trial click waits until the chooser has slid in, its foot included.
  await radio.click({ trial: true });
  // The grinder chooser takes a row at once; the others wait for "Choose".
  const choose = page.getByRole('button', { name: 'Choose', exact: true });
  if (!(await choose.isVisible())) {
    return radio;
  }
  await radio.click();
  return choose;
}

/** Puts `option` into a field of the brew form through its chooser. */
export async function chooseInBrewSelect(
  page: Page,
  label: string,
  option: string,
): Promise<void> {
  const take = await openBrewSelect(page, label, option);
  await take.click();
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

/** Opens the sheet of the n-th brew card of the Brews tab and picks `action`. */
export async function brewAction(
  page: Page,
  action: string,
  index = 0,
): Promise<void> {
  await openCardSheet(brewCards(page).nth(index));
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
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await showBrewsTab(page);
}

/**
 * Opens Profile › Fields › Template (the row "Brew fields" of the group
 * Brewing leads to Profile › Fields): the fields of every method without
 * its own, in the editor of the fields of a method.
 */
export async function openFieldsTemplate(page: Page): Promise<void> {
  await openFromProfile(page, 'Brew fields');
  await expect(page).toHaveURL(/\/home\/profile\/fields$/);
  await page.getByRole('button', { name: /^Template/ }).click();
  await expect(page).toHaveURL(/\/home\/profile\/fields\/template$/);
}

/** Switches the field `name` into or out of the form, in the list of the fields. */
export async function setInForm(
  page: Page,
  name: string,
  inForm: boolean,
): Promise<void> {
  await setParameter(page, `${name} in the form`, inForm);
}

/**
 * Sets a switch of the sheet of the field whose name starts with `field`
 * and closes it.
 */
export async function setFieldSwitch(
  page: Page,
  field: string,
  name: 'New brew: take the last value' | 'Take over when repeating',
  checked: boolean,
): Promise<void> {
  await openFieldSheet(page, field);
  await setParameter(page, name, checked);
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

/** Shows a tab of the page of the fields, chosen by keyboard or not. */
export async function showFieldsTab(
  page: Page,
  name: 'Form' | 'Prefill' | 'Card',
): Promise<void> {
  const tab = page
    .getByRole('radiogroup', { name: 'Edit', exact: true })
    .getByRole('radio', { name, exact: true });
  // A tap while the page still comes in does not reach it.
  await settle(page);
  await tab.click();
  await expect(tab).toBeChecked();
}

/** Opens the sheet of the field whose name starts with `field`. */
export async function openFieldSheet(page: Page, field: string): Promise<void> {
  await page
    .getByRole('button', { name: new RegExp(`^${escapeRegExp(field)}`) })
    .click();
  await expect(page.getByRole('dialog')).toBeVisible();
}

/**
 * In the list of the fields, drags the row `label` above the row `above` with its
 * drag handle, which is hidden from screen readers (their users move rows
 * with the move buttons instead), so it is found by its element.
 */
export async function dragParameterAbove(
  page: Page,
  label: string,
  above: string,
): Promise<void> {
  const row = (text: string) =>
    page.getByRole('listitem').filter({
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
 * Leaves the template of the fields and returns to the brew list through
 * Profile › Fields, the settings group Brewing and the hub.
 */
export async function backToBrews(page: Page): Promise<void> {
  // The pages below stay in the page with their own back buttons; the page
  // on top comes last.
  await page.getByRole('button', { name: 'Back', exact: true }).last().click();
  await expect(page).toHaveURL(/\/home\/profile\/fields$/);
  await page.getByRole('button', { name: 'Back', exact: true }).last().click();
  await expect(page).toHaveURL(/\/home\/profile\/settings\/bruehen$/);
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
    page.getByRole('button', { name: 'New brew' }).filter({ visible: true }),
  ).toHaveCount(1);
}

/** Sets or clears a switch; its name starts with `name`. */
export async function setParameter(
  page: Page,
  name: string,
  checked: boolean,
): Promise<void> {
  const box = page.getByRole('switch', {
    name: new RegExp(`^${escapeRegExp(name)}`),
  });
  // A click during the page transition can get lost; click until it sticks.
  await expect(async () => {
    if ((await box.isChecked()) !== checked) {
      await box.click();
    }
    await expect(box).toBeChecked({ checked, timeout: 1000 });
  }).toPass();
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
