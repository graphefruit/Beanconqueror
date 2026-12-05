import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { dialogsClosed } from './support/beans';
import {
  addToolInForm,
  createPreparationDataSet,
  dialogTitled,
  ESPRESSO_NOTE,
  formName,
  openEditForm,
  pageTools,
  preparationAction,
  preparationCard,
  preparationForm,
  preparationNames,
  PREPARATIONS,
  seededPreparation,
  startWithPreparations,
  storedPreparation,
  storedPreparations,
  toolChips,
  TOOLS,
} from './support/preparations';
import { readStoredValue } from './support/stored-values';
import { toast } from './support/toast';

/**
 * Editing and duplicating a preparation method in the one form (V4 K08, K09): what "Save"
 * stores, that closing with changes asks first, changing the type on the grid, the page of
 * accessories, and the read-only details with the use of each tool.
 */

const note = (page: Page) =>
  preparationForm(page).getByRole('textbox', { name: 'Note' });

test('saving an edited method stores the changed values', async ({ page }) => {
  const data = createPreparationDataSet();
  await startWithPreparations(page, data);
  const before = seededPreparation(data, PREPARATIONS.espresso);

  await openEditForm(page, PREPARATIONS.espresso);
  await expect(
    preparationForm(page).getByRole('button', { name: /^Type, / }),
  ).toHaveAccessibleName('Type, Espresso Machine');
  await expect(formName(page)).toHaveValue(PREPARATIONS.espresso);
  await expect(
    preparationForm(page).getByRole('button', { name: /^Style, / }),
  ).toHaveAccessibleName('Style, Espresso');
  await expect(note(page)).toHaveValue(ESPRESSO_NOTE);

  await formName(page).fill('Lever machine');
  await note(page).fill('New gasket');
  await addToolInForm(page, 'Bottomless portafilter');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(toast(page, 'Preparation has been edited')).toBeVisible();
  await dialogsClosed(page);
  await expect(preparationCard(page, 'Lever machine')).toBeVisible();
  expect(await preparationNames(page)).toEqual([
    PREPARATIONS.v60,
    'Lever machine',
    PREPARATIONS.jebena,
  ]);

  const device = await readStoredValue<{ device_id: string }>(page, 'DEVICE');
  const stored = await storedPreparation(page, 'Lever machine');
  expect(stored).toMatchObject({
    ...before,
    name: 'Lever machine',
    note: 'New gasket',
    tools: [
      {
        name: 'Bottomless portafilter',
        archived: false,
        config: { uuid: expect.any(String) },
      },
    ],
    config: {
      ...before.config,
      rev: 1,
      updated_at: expect.any(Number),
      updated_by: device?.device_id,
    },
  });
  // No other method was written.
  expect(
    (await storedPreparations(page)).filter(
      (entry) => entry.config.uuid !== before.config.uuid,
    ),
  ).toEqual(data.PREPARATION.filter((entry) => entry !== before));
});

test('another type on the grid sets its style and keeps the name and the fields', async ({
  page,
}) => {
  const data = createPreparationDataSet();
  await startWithPreparations(page, data);
  const before = seededPreparation(data, PREPARATIONS.v60);

  await openEditForm(page, PREPARATIONS.v60);
  await expect(
    preparationForm(page).getByRole('button', { name: /^Type, / }),
  ).toHaveAccessibleName('Type, V60');
  await preparationForm(page)
    .getByRole('button', { name: /^Type, / })
    .click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Change type' }),
  ).toBeVisible();
  const types = dialogTitled(page, 'Change type');
  await expect(
    types.getByRole('button', { name: 'V60', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await types
    .getByRole('button', { name: 'Espresso Machine', exact: true })
    .click();
  await expect(
    preparationForm(page).getByRole('button', { name: /^Style, / }),
  ).toHaveAccessibleName('Style, Espresso');
  await expect(formName(page)).toHaveValue(PREPARATIONS.v60);
  await page.getByRole('button', { name: 'Save' }).click();
  await dialogsClosed(page);

  const stored = await storedPreparation(page, PREPARATIONS.v60);
  expect([stored?.type, stored?.style_type]).toEqual([
    'PORTAFILTER',
    'ESPRESSO',
  ]);
  // The fields of the method stay as they were.
  expect(stored?.use_custom_parameters).toBe(before.use_custom_parameters);
});

test('a method without a name is not saved', async ({ page }) => {
  const data = createPreparationDataSet();
  await startWithPreparations(page, data);

  await openEditForm(page, PREPARATIONS.v60);
  await formName(page).fill('');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(formName(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await storedPreparations(page)).toEqual(data.PREPARATION);
});

test('closing with changes asks first; closing without them does not', async ({
  page,
}) => {
  const data = createPreparationDataSet();
  await startWithPreparations(page, data);

  await openEditForm(page, PREPARATIONS.v60);
  expect(await toolChips(page)).toEqual([
    `${TOOLS.paper} ✓`,
    `${TOOLS.metal} ✓`,
    TOOLS.cloth,
  ]);
  await page.getByRole('button', { name: 'Close editing' }).click();
  await dialogsClosed(page);

  await openEditForm(page, PREPARATIONS.v60);
  await formName(page).fill('Changed');
  await preparationForm(page)
    .getByRole('button', { name: TOOLS.paper })
    .click();
  await page.getByRole('button', { name: 'Close editing' }).click();
  const question = page.getByRole('alertdialog');
  await expect(question).toBeVisible();
  await question.getByRole('button', { name: 'Yes', exact: true }).click();
  await dialogsClosed(page);

  expect(await preparationNames(page)).toEqual([
    PREPARATIONS.v60,
    PREPARATIONS.espresso,
    PREPARATIONS.jebena,
  ]);
  expect(await storedPreparations(page)).toEqual(data.PREPARATION);
});

test('"Repeat" opens the form of a copy, which only "Save" adds', async ({
  page,
}) => {
  const data = createPreparationDataSet();
  await startWithPreparations(page, data);

  await preparationAction(page, PREPARATIONS.espresso, 'Repeat');
  await expect(
    preparationForm(page).getByText(
      `Copy of ${PREPARATIONS.espresso} with type, style, accessories, fields and note.`,
    ),
  ).toBeVisible();
  await expect(formName(page)).toHaveValue(`Copy of ${PREPARATIONS.espresso}`);
  await expect(formName(page)).toBeFocused();
  expect(await storedPreparations(page)).toEqual(data.PREPARATION);

  await page.getByRole('button', { name: 'Save' }).click();
  await expect(
    toast(page, 'Preparation method copied successfully'),
  ).toBeVisible();
  await dialogsClosed(page);
  const copy = (await storedPreparations(page)).at(-1)!;
  expect([copy.name, copy.note, copy.type]).toEqual([
    `Copy of ${PREPARATIONS.espresso}`,
    ESPRESSO_NOTE,
    'PORTAFILTER',
  ]);
});

test('the page of accessories stores a new accessory, and the form keeps it', async ({
  page,
}) => {
  await startWithPreparations(page);

  await openEditForm(page, PREPARATIONS.v60);
  await page.getByRole('button', { name: 'Manage accessories' }).click();
  const tools = dialogTitled(page, 'Accessories');
  await expect
    .poll(() => pageTools(page))
    .toEqual([`${TOOLS.paper}, 2 brews`, `${TOOLS.metal}, 1 brew`]);
  await expect(tools.getByText('Archive · 1 accessory')).toBeVisible();
  await tools.getByText('Add accessory').click();
  await page.getByRole('alertdialog').getByRole('textbox').fill('Kettle');
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Save' })
    .click();
  await expect.poll(() => pageTools(page)).toContain('Kettle, 0 brews');
  await tools.getByRole('button', { name: 'Back to Edit method' }).click();

  await expect
    .poll(() => toolChips(page))
    .toEqual([`${TOOLS.paper} ✓`, `${TOOLS.metal} ✓`, TOOLS.cloth, 'Kettle ✓']);
  // Stored by the page already: closing the form does not ask.
  await page.getByRole('button', { name: 'Close editing' }).click();
  await dialogsClosed(page);
  const v60 = await storedPreparation(page, PREPARATIONS.v60);
  expect(v60?.tools.map((tool) => tool.name)).toContain('Kettle');
});

test('a tap on a card and "Details" show the method read-only', async ({
  page,
}) => {
  await startWithPreparations(page);
  const details = page.getByRole('dialog', { name: 'Preparation details' });

  for (const open of [
    () => preparationCard(page, PREPARATIONS.v60).locator('ion-card').click(),
    () => preparationAction(page, PREPARATIONS.v60, 'Details'),
  ]) {
    await open();
    await expect(details).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Preparation details' }),
    ).toBeVisible();
    const detail = page.locator('app-preparation-detail');
    await expect(detail.locator('ion-item')).toHaveText([
      /Preparation method:\s*V60/,
      /Name:\s*V60/,
      /Preparation style:\s*Pourover/,
      /Accessories:/,
      /Notes:/,
    ]);
    // Every tool, the archived one as well, with the number of brews it was used in.
    await expect(detail.locator('ion-chip')).toHaveText([
      /^Paper filter\s*2$/,
      /^Metal filter\s*1$/,
      /^Cloth filter\s*1$/,
    ]);
    await page.getByRole('button', { name: 'Cancel' }).click();
    await dialogsClosed(page);
  }

  await preparationAction(page, PREPARATIONS.espresso, 'Details');
  const detail = page.locator('app-preparation-detail');
  await expect(detail.locator('ion-chip')).toHaveCount(0);
  await expect(detail.locator('ion-item').nth(3)).toHaveText(
    /Accessories:\s*-/,
  );
  await expect(detail.locator('pre')).toHaveText(ESPRESSO_NOTE, {
    useInnerText: true,
  });
  // The back button of the dialog, not the one of the page behind it.
  await details.getByRole('button', { name: 'Back', exact: true }).click();
  await dialogsClosed(page);
});
