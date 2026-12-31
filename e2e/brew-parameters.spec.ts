import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import {
  addPreparationMethod,
  backToBrews,
  BEVERAGE,
  BREW_TEST_START,
  brewAction,
  brewField,
  chooseInBrewSelect,
  dragParameterAbove,
  fillBrewField,
  leaveBrewForm,
  openAddBrew,
  openFieldSheet,
  openFieldsTemplate,
  saveBrew,
  setFieldSwitch,
  setInForm,
  setParameter,
  vesselField,
  WATER,
} from './support/brew-form';
import { detailGroup, detailTerms } from './support/details';
import { startWithFirstBrew } from './support/first-brew';
import { showScreen } from './support/navigation';
import { openPreparationDetailRow } from './support/preparations';
import { toast } from './support/toast';

/**
 * Characterization of the brew parameter customizing as it works today:
 * which fields the brew form shows (globally and per preparation method),
 * their order, and which values are pre-filled from the last brew or copied
 * when a brew is repeated. Each test starts with one bean, a V60, one grinder
 * and one brew of 18 g / 300 g.
 */

// Setup plus several page changes per test; under parallel load this can
// exceed the default 30 s.
test.describe.configure({ timeout: 60_000 });

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: BREW_TEST_START });
  await startWithFirstBrew(page, BREW_TEST_START);
});

async function top(locator: Locator): Promise<number> {
  const box = await locator.boundingBox();
  expect(box, 'element has a layout box').not.toBeNull();
  return box!.y;
}

/** Expects the elements to be laid out from top to bottom in this order. */
async function expectVisualOrder(elements: Locator[]): Promise<void> {
  const tops: number[] = [];
  for (const element of elements) {
    tops.push(await top(element));
  }
  expect(tops, 'vertical positions').toEqual([...tops].sort((a, b) => a - b));
}

const beanSelect = (page: Page) =>
  page.getByRole('button', { name: /^Bean Type, / });
const grinderSelect = (page: Page) =>
  page.getByRole('button', { name: /^Grinder, / });
const methodSelect = (page: Page) =>
  page.getByRole('button', { name: /^Preparation, / });
/** Fields that are switched off in a fresh install. */
const HIDDEN_BY_DEFAULT = [
  'Bean weight (g)',
  'Grind Time',
  'Grind Speed (rpm)',
  'Brew profile',
  'Temperature Time',
  'First drip time',
  'Coffee Type',
  'Coffee Concentration',
  'Total dissolved solids %',
];

test('a filter method shows the default fields, sorted by the default order', async ({
  page,
}) => {
  await openAddBrew(page);

  for (const name of [
    'Grind Setting',
    'Dose (g)',
    'Brew Temperature',
    'Brew time',
    'Bloom Time / Pre-infusion',
    'Notes',
    'Creation Date',
  ]) {
    await expect(brewField(page, name), name).toBeVisible();
  }
  await expect(brewField(page, WATER)).toBeVisible();
  await expect(brewField(page, BEVERAGE)).toBeVisible();
  await expect(page.getByRole('slider', { name: /Rating/ })).toBeVisible();
  for (const name of HIDDEN_BY_DEFAULT) {
    await expect(brewField(page, name), name).toHaveCount(0);
  }
  await expect(page.getByRole('button', { name: /^Water, / })).toHaveCount(0);
  await expect(vesselField(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Accessories/ })).toHaveCount(
    0,
  );
  await expect(page.getByRole('button', { name: 'Add Photo' })).toHaveCount(0);

  // The bean comes first on screen and in the markup, which screen readers
  // follow.
  await expectVisualOrder([
    beanSelect(page),
    brewField(page, 'Dose (g)'),
    grinderSelect(page),
    brewField(page, 'Grind Setting'),
    methodSelect(page),
    brewField(page, 'Brew Temperature'),
  ]);
  await expectVisualOrder([
    brewField(page, WATER),
    brewField(page, BEVERAGE),
    page.getByRole('slider', { name: /Rating/ }),
    brewField(page, 'Notes'),
    brewField(page, 'Creation Date'),
  ]);
});

test('an espresso method replaces the amount of water by first drip and coffee brew time', async ({
  page,
}) => {
  await addPreparationMethod(page, 'Espresso Machine');
  await openAddBrew(page);
  // A new brew starts with the method used last, the V60.
  await expect(
    page.getByRole('heading', { name: 'New brew', exact: true }),
  ).toBeVisible();
  await chooseInBrewSelect(page, 'Preparation', 'Espresso Machine');
  await expect(methodSelect(page)).toHaveAccessibleName(
    'Preparation, Espresso Machine',
  );
  // An espresso is a new brew too.
  await expect(
    page.getByRole('heading', { name: 'New brew', exact: true }),
  ).toBeVisible();

  // Which fields an espresso method shows is a component test of the brew
  // field layout; the brew ratio moves to the beverage quantity.
  await expect(brewField(page, WATER)).toHaveCount(0);
  await fillBrewField(page, 'Dose (g)', '18');
  await fillBrewField(page, BEVERAGE, '36');
  await expect(brewField(page, BEVERAGE)).toHaveAccessibleName(
    /^Beverage quantity \(1\s:\s2\.00 , 500 g\/l\)$/,
  );

  // Switching the method in the open form switches the field set.
  await chooseInBrewSelect(page, 'Preparation', 'V60');
  await expect(brewField(page, WATER)).toBeVisible();
  await expect(brewField(page, 'First drip time')).toHaveCount(0);
});

test('the fields of the template hide and show fields in the brew form', async ({
  page,
}) => {
  await openFieldsTemplate(page);
  // Bean and method are always in the form: no switch.
  for (const name of ['Bean Type', 'Preparation']) {
    await expect(
      page.getByRole('switch', { name: `${name} in the form` }),
    ).toHaveCount(0);
  }
  await setInForm(page, 'Grind Setting', false);
  await setInForm(page, 'Brew Temperature', false);
  await setInForm(page, 'Bloom Time / Pre-infusion', false);
  await setInForm(page, 'Coffee Type', true);
  await setInForm(page, 'Brew profile', true);
  await setInForm(page, 'Vessel', true);
  await setInForm(page, 'Total dissolved solids %', true);
  await setInForm(page, 'Grind Time', true);
  await setInForm(page, 'Attachments / Photos', true);
  await backToBrews(page);

  await openAddBrew(page);
  await expect(brewField(page, 'Grind Setting')).toHaveCount(0);
  await expect(brewField(page, 'Brew Temperature')).toHaveCount(0);
  await expect(brewField(page, 'Bloom Time / Pre-infusion')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Set bloom time' }),
  ).toHaveCount(0);
  await expect(brewField(page, 'Coffee Type')).toBeVisible();
  // The fields that suggest earlier entries, in one list without sections:
  // vessel and profile of the recipe, the coffee type after the brew time.
  for (const name of ['Before brewing', 'While brewing', 'After brewing']) {
    await expect(page.getByRole('heading', { name })).toHaveCount(0);
  }
  await expectVisualOrder([
    vesselField(page),
    brewField(page, 'Brew profile'),
    brewField(page, 'Coffee Type'),
  ]);
  await expect(brewField(page, 'Total dissolved solids %')).toBeVisible();
  // Grind time additionally needs a grinder that has a timer; this one has none.
  await expect(brewField(page, 'Grind Time')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add Photo' })).toBeVisible();
  // Extraction yield needs ground coffee, beverage quantity and TDS.
  await expect(page.getByText(/Extraction Yield %:/)).toBeVisible();

  // The details show the fields switched on that the brew has, and never
  // one switched off, even where the brew still has a value for it.
  await brewField(page, 'Coffee Type').fill('Espresso');
  await fillBrewField(page, 'Total dissolved solids %', '1,35');
  await saveBrew(page);
  await brewAction(page, 'Details');
  const result = detailGroup(page, 'Result');
  expect(await detailTerms(result)).toEqual(
    expect.arrayContaining(['Coffee Type', 'Total dissolved solids (TDS)']),
  );
  expect(await detailTerms(detailGroup(page, 'Grinding'))).not.toContain(
    'Grind Setting',
  );
});

test('the search of the fields finds them by other words too and switches the one found', async ({
  page,
}) => {
  await openFieldsTemplate(page);
  const rows = page
    .getByRole('list', { name: /^Fields/ })
    .getByRole('listitem');
  const all = await rows.count();
  const search = page.getByRole('searchbox', { name: 'Search field' });

  await search.fill('equipment');
  await expect(rows).toHaveCount(3);
  await expect(rows).toContainText(['Accessories', 'Water', 'Vessel']);
  await setInForm(page, 'Vessel', true);
  await expect(rows).toHaveCount(3);
  await expect(search).toHaveValue('equipment');

  await search.fill('xyz');
  await expect(page.getByText('No field found for “xyz”.')).toBeVisible();
  await search.fill('');
  await expect(rows).toHaveCount(all);

  await backToBrews(page);
  await openAddBrew(page);
  await expect(vesselField(page)).toBeVisible();
});

test('the order of the fields of the template is the order of the brew form', async ({
  page,
}) => {
  await openFieldsTemplate(page);
  // All fields in one list, without sections.
  const list = page.getByRole('list', { name: /^Fields/ });
  const row = (name: string) =>
    list.getByRole('listitem').filter({
      has: page.getByText(name, { exact: true }),
    });
  await expectVisualOrder([row('Bean Type'), row('Bean weight (g)')]);
  await expect(list.getByRole('heading')).toHaveCount(0);

  await dragParameterAbove(page, 'Brew Temperature', 'Bean Type');
  // The dropped row is moved in the markup once the drop has completed.
  await expect(list.getByRole('listitem').first()).toContainText(
    'Brew Temperature',
  );
  await backToBrews(page);

  await openAddBrew(page);
  await expectVisualOrder([
    brewField(page, 'Brew Temperature'),
    beanSelect(page),
    brewField(page, 'Dose (g)'),
  ]);
});

// The fields of a method open from "Fields and hints" of its detail.
test('custom parameters of a method replace the global ones for that method only', async ({
  page,
}) => {
  await page.getByRole('tab', { name: 'Profile' }).click();
  await page.getByRole('button', { name: /^Preparations/ }).click();
  await openPreparationDetailRow(page, 'V60', /^Fields/);
  // Ionic projects modal content into the dialog through a slot, so locators
  // cannot be chained below the dialog; the page behind it is hidden anyway.
  // A method added "As template" shows the template's fields and says so;
  // its first change stores them as its own.
  await expect(
    page.getByText('As the template. A change creates own fields for V60.'),
  ).toBeVisible();
  // One list of all fields, each with its switch "in the form".
  const inForm = (name: string) =>
    page.getByRole('switch', { name: `${name} in the form` });
  await expect(inForm('First drip time')).toBeChecked();
  // A row keeps its name beside the switch: Ionic stretches a switch in an
  // item over the whole row, which squeezed the name to a letter per line.
  const row = page
    .getByRole('listitem')
    .filter({ has: inForm('First drip time') });
  const rowBox = await row.boundingBox();
  const nameBox = await row.getByRole('button').boundingBox();
  const switchBox = await inForm('First drip time').boundingBox();
  expect(rowBox?.height).toBeLessThan(80);
  expect(nameBox?.width).toBeGreaterThan(switchBox?.width ?? Infinity);
  // The switches for all fields keep the end of their row, as every other
  // switch row: the rule of the field rows had moved them into the middle
  // and pushed the one of two lines over the edge.
  // The bean age by brew date is a value of the tab "Card" only.
  const all = page.getByRole('group', { name: 'For all fields' });
  await expect(all.getByRole('switch')).toHaveCount(2);
  const listBox = await all.boundingBox();
  const listEnd = listBox!.x + listBox!.width;
  // eslint-disable-next-line playwright/no-raw-locators -- the track of a switch has no role
  for (const track of await all.locator('ion-toggle .toggle-icon').all()) {
    const trackBox = await track.boundingBox();
    const trackEnd = trackBox!.x + trackBox!.width;
    expect(trackEnd).toBeLessThanOrEqual(listEnd - 8);
    expect(trackEnd).toBeGreaterThan(listEnd - 40);
  }
  await inForm('Brew Temperature').click();
  await expect(inForm('Brew Temperature')).not.toBeChecked();
  await expect(toast(page, 'Own fields created for V60')).toBeVisible();
  await expect(page.getByText(/^As the template\. A change/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await addPreparationMethod(page, 'Espresso Machine');

  await openAddBrew(page);
  // The unused Espresso Machine keeps the global set.
  await chooseInBrewSelect(page, 'Preparation', 'Espresso Machine');
  await expect(methodSelect(page)).toHaveAccessibleName(
    'Preparation, Espresso Machine',
  );
  await expect(brewField(page, 'Brew Temperature')).toBeVisible();

  await chooseInBrewSelect(page, 'Preparation', 'V60');
  await expect(brewField(page, 'Brew Temperature')).toHaveCount(0);
  // With custom parameters, first drip time also shows for a filter method.
  await expect(brewField(page, 'First drip time')).toBeVisible();
  await expect(page.getByText(/Coffee Brew Time:/)).toBeVisible();
});

// Profile › Fields: the template is changed in the same editor as a method.
test('the template has the editor of a method', async ({ page }) => {
  await showScreen(page, '/home/profile/fields');
  await page.getByRole('button', { name: /^Template/ }).click();
  await expect(page).toHaveURL(/\/home\/profile\/fields\/template$/);
  for (const tab of ['Fields', 'Preview']) {
    await expect(
      page.getByRole('tab', { name: tab, exact: true }),
    ).toBeVisible();
  }
  // The template repeats with its fields: no switch for all to repeat; the
  // bean age by brew date is a value of the tab "Card" only.
  const all = page.getByRole('group', { name: 'For all fields' });
  await expect(all.getByRole('switch')).toHaveCount(1);

  // A field out of the form stays at its place, its name grey.
  const temperature = page.getByRole('switch', {
    name: 'Brew Temperature in the form',
  });
  await temperature.click();
  await expect(temperature).not.toBeChecked();
  await expect(
    page.getByRole('listitem').filter({ has: temperature }),
  ).toHaveClass(/\boff\b/);
  // Out of the form its sheet offers only to switch it on; the card is
  // chosen in the tab "Card", not here.
  await openFieldSheet(page, 'Brew Temperature');
  const inForm = page.getByRole('switch', { name: /^In the form/ });
  await expect(inForm).not.toBeChecked();
  await inForm.click();
  await expect(inForm).toBeChecked();
  await expect(
    page.getByRole('switch', { name: /^Show on the card/ }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Close' }).click();
});

test('without preset values a new brew starts empty', async ({ page }) => {
  await openAddBrew(page);
  await expect(brewField(page, 'Dose (g)')).toHaveValue('0');
  await expect(brewField(page, WATER)).toHaveValue('0');
  await expect(brewField(page, 'Grind Setting')).toHaveValue('');
  // The timer shows nothing at first and 0:00 shortly after.
  await expect(brewField(page, 'Brew time')).toHaveValue(/^(0:00)?$/);
});

test('preset values copy the chosen fields of the last brew into a new brew', async ({
  page,
}) => {
  // Add a second method that sorts first by name, to see the last brew's method win.
  await addPreparationMethod(page, 'Espresso Machine');
  await openFieldsTemplate(page);
  const preset = page.getByRole('switch', { name: 'Preset Values?' });
  await expect(preset).not.toBeChecked();
  // Without presetting, the sheet of a field offers no preset.
  const sheetPreset = page.getByRole('switch', { name: /^Preset/ });
  const closeSheet = async () => {
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  };
  await openFieldSheet(page, 'Grind Setting');
  await expect(sheetPreset).toHaveCount(0);
  await closeSheet();
  await setParameter(page, 'Preset Values?', true);
  // Defaults: notes and rating are not carried over.
  for (const [field, checked] of [
    ['Notes', false],
    ['Rating', false],
    ['Dose', true],
  ] as const) {
    await openFieldSheet(page, field);
    await expect(sheetPreset, field).toBeChecked({ checked });
    await closeSheet();
  }
  await backToBrews(page);

  // Last brew: V60, 18 g / 300 g. Give it notes, a rating and a grind setting.
  await brewAction(page, 'Edit');
  await fillBrewField(page, 'Grind Setting', '22');
  await fillBrewField(page, 'Notes', 'Too bitter');
  await fillBrewField(page, 'Brew Temperature', '92,5');
  await page.getByRole('slider', { name: /Rating/ }).focus();
  await page.keyboard.press('ArrowRight');
  await saveBrew(page);

  await openAddBrew(page);
  await expect(methodSelect(page)).toHaveAccessibleName('Preparation, V60');
  await expect(brewField(page, 'Dose (g)')).toHaveValue('18');
  await expect(brewField(page, WATER)).toHaveValue('300');
  await expect(brewField(page, 'Grind Setting')).toHaveValue('22');
  await expect(brewField(page, 'Brew Temperature')).toHaveValue('92.5');
  await expect(brewField(page, 'Notes')).toHaveValue('');
  await expect(page.getByRole('slider', { name: /Rating/ })).toHaveAttribute(
    'aria-valuenow',
    '0',
  );
  await leaveBrewForm(page);

  // Switching a field off stops copying it.
  await openFieldsTemplate(page);
  await setFieldSwitch(page, 'Dose', 'Preset', false);
  await backToBrews(page);
  await openAddBrew(page);
  await expect(brewField(page, WATER)).toHaveValue('300');
  await expect(brewField(page, 'Dose (g)')).toHaveValue('0');
});

test('repeat parameters decide what a repeated brew copies', async ({
  page,
}) => {
  await openFieldsTemplate(page);
  // Everything is copied by default; the method is always in the form and
  // offers nothing to copy.
  const repeat = page.getByRole('switch', { name: 'Take over when repeating' });
  await openFieldSheet(page, 'Notes');
  await expect(repeat).toBeChecked();
  await page.getByRole('button', { name: 'Close' }).click();
  await openFieldSheet(page, 'Preparation');
  // Ionic slots the sheet into its dialog: its texts are found on the page.
  await expect(repeat).toHaveCount(0);
  await expect(page.getByText('Take over when repeating')).toHaveCount(0);
  await expect(page.getByText('In the form', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await setFieldSwitch(page, 'Dose', 'Take over when repeating', false);
  await backToBrews(page);

  await brewAction(page, 'Repeat');
  await expect(brewField(page, WATER)).toHaveValue('300');
  await expect(brewField(page, 'Dose (g)')).toHaveValue('0');
  await saveBrew(page);
});
