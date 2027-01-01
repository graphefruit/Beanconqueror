import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { settle } from './support/axe';
import { pressHardwareBack } from './support/back-button';
import { dialogsClosed } from './support/beans';
import { answerDiscardQuestion, discardQuestion } from './support/discard';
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
 * Editing and duplicating a preparation method in the one form: what "Save"
 * stores, that closing with changes asks first, changing the type on the grid and the page of
 * accessories. The detail has a spec of its own (preparation-detail.spec.ts).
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
    preparationForm(page).getByRole('button', { name: /^Preparation style, / }),
  ).toHaveAccessibleName('Preparation style, Espresso');
  await expect(note(page)).toHaveValue(ESPRESSO_NOTE);

  await formName(page).fill('Lever machine');
  await note(page).fill('New gasket');
  await addToolInForm(page, 'Bottomless portafilter');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(toast(page, 'Preparation has been edited')).toBeVisible();
  await dialogsClosed(page);
  await expect(preparationCard(page, 'Lever machine')).toBeVisible();
  await expect
    .poll(() => preparationNames(page))
    .toEqual(['Lever machine', PREPARATIONS.v60, PREPARATIONS.jebena]);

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
    preparationForm(page).getByRole('button', { name: /^Preparation style, / }),
  ).toHaveAccessibleName('Preparation style, Espresso');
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
  await expect.poll(() => storedPreparations(page)).toEqual(data.PREPARATION);
});

test('closing with changes asks first; closing without them does not', async ({
  page,
}) => {
  const data = createPreparationDataSet();
  await startWithPreparations(page, data);

  await openEditForm(page, PREPARATIONS.v60);
  await expect
    .poll(() => toolChips(page))
    .toEqual([`${TOOLS.paper} ✓`, `${TOOLS.metal} ✓`, TOOLS.cloth]);
  await page.getByRole('button', { name: 'Close editing' }).click();
  await dialogsClosed(page);

  await openEditForm(page, PREPARATIONS.v60);
  await formName(page).fill('Changed');
  await preparationForm(page)
    .getByRole('button', { name: TOOLS.paper })
    .click();
  await page.getByRole('button', { name: 'Close editing' }).click();
  const question = discardQuestion(page);
  await expect(question).toBeVisible();
  await answerDiscardQuestion(page, 'Discard');
  await dialogsClosed(page);

  await expect
    .poll(() => preparationNames(page))
    .toEqual([PREPARATIONS.espresso, PREPARATIONS.v60, PREPARATIONS.jebena]);
  await expect.poll(() => storedPreparations(page)).toEqual(data.PREPARATION);
});

test('"Duplicate" opens the form of a copy, which only "Save" adds', async ({
  page,
}) => {
  const data = createPreparationDataSet();
  await startWithPreparations(page, data);

  await preparationAction(page, PREPARATIONS.espresso, 'Duplicate');
  await expect(
    preparationForm(page).getByText(
      `Copy of ${PREPARATIONS.espresso} with type, preparation style, accessories, fields and note.`,
    ),
  ).toBeVisible();
  await expect(formName(page)).toHaveValue(`Copy of ${PREPARATIONS.espresso}`);
  await expect(formName(page)).toBeFocused();
  await expect.poll(() => storedPreparations(page)).toEqual(data.PREPARATION);

  await page.getByRole('button', { name: 'Save' }).click();
  await expect(toast(page, 'Preparation copied successfully')).toBeVisible();
  await dialogsClosed(page);
  const copy = (await storedPreparations(page)).at(-1)!;
  expect([copy.name, copy.note, copy.type]).toEqual([
    `Copy of ${PREPARATIONS.espresso}`,
    ESPRESSO_NOTE,
    'PORTAFILTER',
  ]);
});

test('a copy is as it was once its fields were only looked at, also left with Escape or the back of the phone', async ({
  page,
}) => {
  const data = createPreparationDataSet();
  // It follows the template, which has other fields than its own ones that are stored.
  const source = seededPreparation(data, PREPARATIONS.espresso);
  Object.assign(source, {
    use_custom_parameters: false,
    manage_parameters: { tds: true, note: false },
  });
  await startWithPreparations(page, data);
  await preparationAction(page, PREPARATIONS.espresso, 'Duplicate');
  await expect(formName(page)).toBeFocused();
  const fields = dialogTitled(page, 'Fields');

  for (const leave of [
    () => page.keyboard.press('Escape'),
    () => pressHardwareBack(page),
  ]) {
    await preparationForm(page)
      .getByRole('button', { name: /^Fields, As template/ })
      .click();
    await expect(fields).toBeVisible();
    await settle(page);
    await leave();
    await expect(fields).toHaveCount(0);
  }

  await page.getByRole('button', { name: 'Close editing' }).click();
  await dialogsClosed(page);
  await expect(discardQuestion(page)).toHaveCount(0);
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
  await expect(
    tools.getByRole('button', { name: 'Archive, 1 accessory' }),
  ).toBeVisible();
  await tools.getByText('Add accessory').click();
  const sheet = dialogTitled(page, 'New accessory');
  await sheet
    .getByRole('textbox', { name: 'Name', disabled: false })
    .fill('Kettle');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toHaveCount(0);
  await expect.poll(() => pageTools(page)).toContain('Kettle, 0 brews');
  await tools.getByRole('button', { name: 'Back to Edit preparation' }).click();

  await expect
    .poll(() => toolChips(page))
    .toEqual([`${TOOLS.paper} ✓`, `${TOOLS.metal} ✓`, TOOLS.cloth, 'Kettle ✓']);
  // Stored by the page already: closing the form does not ask.
  await page.getByRole('button', { name: 'Close editing' }).click();
  await dialogsClosed(page);
  const v60 = await storedPreparation(page, PREPARATIONS.v60);
  expect(v60?.tools.map((tool) => tool.name)).toContain('Kettle');
});
