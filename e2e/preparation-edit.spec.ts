import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { dialogsClosed, showTab } from './support/beans';
import {
  createPreparationDataSet,
  ESPRESSO_NOTE,
  preparationAction,
  preparationCard,
  preparationField,
  preparationNames,
  PREPARATIONS,
  preparationSegment,
  seededPreparation,
  startWithPreparations,
  storedPreparation,
  storedPreparations,
  toolChips,
  toolField,
  TOOLS,
} from './support/preparations';
import { readStoredValue } from './support/stored-values';
import { toast } from './support/toast';

/**
 * Characterization of editing a preparation method as it works today: what "Save" stores, that
 * leaving the dialog drops the changes without a question, and archiving from the dialog. The
 * detail has a spec of its own (preparation-detail.spec.ts).
 */

const notes = (page: Page) =>
  page.getByRole('textbox', { name: 'Notes', disabled: false });

async function openEdit(page: Page, name: string): Promise<void> {
  await preparationAction(page, name, 'Edit');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Edit preparation method' }),
  ).toBeVisible();
}

test('saving an edited method stores the changed values', async ({ page }) => {
  const data = createPreparationDataSet();
  await startWithPreparations(page, data);
  const before = seededPreparation(data, PREPARATIONS.espresso);

  await openEdit(page, PREPARATIONS.espresso);
  await expect(
    page.getByRole('button', { name: /^Preparation method, / }),
  ).toHaveAccessibleName('Preparation method, Espresso Machine');
  await expect(preparationField(page, 'Name*')).toHaveValue(
    PREPARATIONS.espresso,
  );
  await expect(
    page.getByRole('button', { name: /^Preparation style, / }),
  ).toHaveAccessibleName('Preparation style, Espresso');
  await expect(notes(page)).toHaveValue(ESPRESSO_NOTE);
  await expect(
    page.getByRole('checkbox', { name: 'Archived?' }),
  ).not.toBeChecked();
  // Without tools there is nothing to sort.
  await expect(
    page.getByRole('button', { name: 'Sort preparation tools' }),
  ).toBeDisabled();

  await preparationField(page, 'Name*').fill('Lever machine');
  await notes(page).fill('New gasket');
  // A tool typed but not added is added by "Save".
  await toolField(page).fill('Bottomless portafilter');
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

test('choosing another type sets its style', async ({ page }) => {
  await startWithPreparations(page);

  await openEdit(page, PREPARATIONS.jebena);
  await expect(
    page.getByRole('button', { name: /^Preparation style, / }),
  ).toHaveAccessibleName('Preparation style, Immersion');
  await expect(
    page.getByRole('button', { name: /^Preparation method, / }),
  ).toHaveAccessibleName('Preparation method, Custom preparation method');
  // Opened from the keyboard: Ionic layers the select's visible wrapper over its button.
  await page.getByRole('button', { name: /^Preparation method, / }).focus();
  await page.keyboard.press('Enter');
  const types = page.getByRole('alertdialog', { name: 'Preparation method' });
  await types
    .getByRole('radio', { name: 'Espresso Machine', exact: true })
    .click();
  await types.getByRole('button', { name: 'Choose' }).click();
  await expect(types).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: /^Preparation style, / }),
  ).toHaveAccessibleName('Preparation style, Espresso');
  // The name stays.
  await expect(preparationField(page, 'Name*')).toHaveValue(
    PREPARATIONS.jebena,
  );
  await page.getByRole('button', { name: 'Save' }).click();
  await dialogsClosed(page);

  const stored = await storedPreparation(page, PREPARATIONS.jebena);
  expect([stored?.type, stored?.style_type]).toEqual([
    'PORTAFILTER',
    'ESPRESSO',
  ]);
});

test('a method without a name is not saved', async ({ page }) => {
  const data = createPreparationDataSet();
  await startWithPreparations(page, data);

  await openEdit(page, PREPARATIONS.v60);
  await preparationField(page, 'Name*').fill('');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(preparationField(page, 'Name*')).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await dialogsClosed(page);
  expect(await storedPreparations(page)).toEqual(data.PREPARATION);
});

test('leaving the dialog drops the changes without a question', async ({
  page,
}) => {
  const data = createPreparationDataSet();
  await startWithPreparations(page, data);

  for (const leave of [
    () => page.getByRole('button', { name: 'Cancel' }).click(),
    () => page.getByRole('button', { name: 'Back', exact: true }).click(),
  ]) {
    await openEdit(page, PREPARATIONS.v60);
    await preparationField(page, 'Name*').fill('Changed');
    await toolField(page).fill('Kalita filter');
    await page.getByRole('button', { name: 'Add tool' }).click();
    await leave();
    await dialogsClosed(page);
  }

  expect(await preparationNames(page)).toEqual([
    PREPARATIONS.v60,
    PREPARATIONS.espresso,
    PREPARATIONS.jebena,
  ]);
  expect(await storedPreparations(page)).toEqual(data.PREPARATION);
  await openEdit(page, PREPARATIONS.v60);
  expect(await toolChips(page, 'preparation-edit')).toEqual([
    TOOLS.paper,
    TOOLS.metal,
    TOOLS.cloth,
  ]);
});

test('"Archived?" in the dialog moves the method to the archive', async ({
  page,
}) => {
  await startWithPreparations(page);

  await openEdit(page, PREPARATIONS.jebena);
  await page.getByRole('checkbox', { name: 'Archived?' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await dialogsClosed(page);

  expect(await preparationNames(page)).toEqual([
    PREPARATIONS.v60,
    PREPARATIONS.espresso,
  ]);
  await showTab(preparationSegment(page, 'Archive'));
  // As stored, not by name.
  expect(await preparationNames(page)).toEqual([
    PREPARATIONS.jebena,
    PREPARATIONS.archived,
  ]);
  expect((await storedPreparation(page, PREPARATIONS.jebena))?.finished).toBe(
    true,
  );
});
