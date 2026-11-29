import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { pressHardwareBack } from './support/back-button';
import { dialogsClosed, showTab } from './support/beans';
import {
  createRoastingDataSet,
  GENE_NOTE,
  machineAction,
  machineCard,
  machineNames,
  MACHINES,
  machineSegment,
  startWithRoastingMachines,
  storedMachine,
  storedMachines,
  textField,
} from './support/roasting';
import { readStoredValue } from './support/stored-values';
import { toast } from './support/toast';

/**
 * Characterization of adding, editing and showing a roasting machine as it works today: the
 * small sheet for adding asks for the name only; notes, archiving and photos come with editing.
 */

async function openAddMachine(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Add roasting machine' }).click();
  // A trial click waits until the sheet has finished sliding in.
  await page.getByRole('button', { name: 'Save' }).click({ trial: true });
}

/**
 * The name field of the edit dialog. Known gap: it points its name to an element that does not
 * exist, so it has no accessible name and is found by its form name.
 */
function editName(page: Page) {
  return page.locator('app-roasting-machine-edit input[name="name"]:enabled');
}

test('a machine is added with its name', async ({ page }) => {
  const data = createRoastingDataSet();
  await startWithRoastingMachines(page, data);

  await openAddMachine(page);
  // Known gap: the sheet has neither a title nor a name.
  await expect(page.getByRole('dialog')).toHaveAccessibleName('');
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add Photo' })).toHaveCount(0);
  await textField(page, 'Name*').fill('Kaffelogic Nano');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(toast(page, 'Roasting machine added')).toBeVisible();
  await dialogsClosed(page);
  expect(await machineNames(page)).toEqual([
    MACHINES.aillio,
    MACHINES.gene,
    MACHINES.ikawa,
    'Kaffelogic Nano',
  ]);

  const device = await readStoredValue<{ device_id: string }>(page, 'DEVICE');
  const stored = await storedMachines(page);
  expect(stored.slice(0, -1)).toEqual(data.ROASTING_MACHINES);
  expect(stored.at(-1)).toEqual({
    name: 'Kaffelogic Nano',
    note: '',
    finished: false,
    attachments: [],
    config: {
      uuid: expect.any(String),
      unix_timestamp: expect.any(Number),
      created_at: expect.any(Number),
      updated_at: expect.any(Number),
      rev: 1,
      updated_by: device?.device_id,
    },
  });
});

test('a machine without a name is not added', async ({ page }) => {
  const data = createRoastingDataSet();
  await startWithRoastingMachines(page, data);

  await openAddMachine(page);
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(textField(page, 'Name*')).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  await expect(
    page.locator('app-roasting-machine-add').getByText('Please enter a name.'),
  ).toBeVisible();
  await expect(page.getByRole('dialog')).toBeVisible();

  await page.getByRole('button', { name: 'Cancel' }).click();
  await dialogsClosed(page);
  expect(await storedMachines(page)).toEqual(data.ROASTING_MACHINES);
});

test('saving an edited machine stores the changed values', async ({ page }) => {
  const data = createRoastingDataSet();
  await startWithRoastingMachines(page, data);
  const before = data.ROASTING_MACHINES.find(
    (machine) => machine.name === MACHINES.gene,
  )!;

  await machineAction(page, MACHINES.gene, 'Edit');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Edit' }),
  ).toBeVisible();
  await expect(editName(page)).toHaveValue(MACHINES.gene);
  await expect(textField(page, 'Notes')).toHaveValue(GENE_NOTE);
  await expect(
    page.getByRole('checkbox', { name: 'Archived?' }),
  ).not.toBeChecked();
  await expect(page.getByRole('button', { name: 'Add Photo' })).toBeVisible();

  await editName(page).fill('Gene Café CBR-101');
  await textField(page, 'Notes').fill('New drum');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(toast(page, 'Roasting machine edited')).toBeVisible();
  await dialogsClosed(page);
  await expect(machineCard(page, 'Gene Café CBR-101')).toBeVisible();
  await expect(machineCard(page, MACHINES.gene)).toHaveCount(0);

  const device = await readStoredValue<{ device_id: string }>(page, 'DEVICE');
  expect(await storedMachine(page, 'Gene Café CBR-101')).toEqual({
    ...before,
    name: 'Gene Café CBR-101',
    note: 'New drum',
    config: {
      ...before.config,
      rev: 1,
      updated_at: expect.any(Number),
      updated_by: device?.device_id,
    },
  });
  // No other machine was written.
  expect(
    (await storedMachines(page)).filter(
      (machine) => machine.config.uuid !== before.config.uuid,
    ),
  ).toEqual(data.ROASTING_MACHINES.filter((machine) => machine !== before));
});

test('a machine without a name is not saved', async ({ page }) => {
  const data = createRoastingDataSet();
  await startWithRoastingMachines(page, data);

  await machineAction(page, MACHINES.ikawa, 'Edit');
  await editName(page).fill('');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(editName(page)).toHaveAttribute('aria-invalid', 'true');
  // The name field has no accessible name (see editName).
  await expect(editName(page)).toHaveAccessibleName('');
  await expect(page.getByRole('dialog', { name: 'Edit' })).toBeVisible();
  expect(await storedMachines(page)).toEqual(data.ROASTING_MACHINES);
});

test('cancelling, the back key and the back button drop the changes without a question', async ({
  page,
}) => {
  const data = createRoastingDataSet();
  await startWithRoastingMachines(page, data);
  const leave = [
    () => page.getByRole('button', { name: 'Cancel' }).click(),
    () => pressHardwareBack(page),
    () =>
      page.locator('ion-modal').getByRole('button', { name: 'Back' }).click(),
  ];

  for (const way of leave) {
    await machineAction(page, MACHINES.ikawa, 'Edit');
    await editName(page).fill('Dropped');
    await way();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await dialogsClosed(page);
    await expect(machineCard(page, MACHINES.ikawa)).toBeVisible();
    await expect(machineCard(page, 'Dropped')).toHaveCount(0);
  }
  expect(await storedMachines(page)).toEqual(data.ROASTING_MACHINES);
});

test('ticking "Archived?" in the dialog moves the machine to the archive', async ({
  page,
}) => {
  await startWithRoastingMachines(page);

  await machineAction(page, MACHINES.ikawa, 'Edit');
  await page.getByRole('checkbox', { name: 'Archived?' }).click();
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(toast(page, 'Roasting machine edited')).toBeVisible();
  await dialogsClosed(page);
  expect(await machineNames(page)).toEqual([MACHINES.aillio, MACHINES.gene]);
  expect((await storedMachine(page, MACHINES.ikawa))?.finished).toBe(true);
  await showTab(machineSegment(page, 'Archive'));
  expect(await machineNames(page)).toEqual([MACHINES.behmor, MACHINES.ikawa]);

  // Taken back the same way.
  await machineAction(page, MACHINES.ikawa, 'Edit');
  await page.getByRole('checkbox', { name: 'Archived?' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await dialogsClosed(page);
  expect(await machineNames(page)).toEqual([MACHINES.behmor]);
  expect((await storedMachine(page, MACHINES.ikawa))?.finished).toBe(false);
});

test('a long press on a card opens the machine for editing', async ({
  page,
}) => {
  await startWithRoastingMachines(page);

  // The edit dialog opens while the finger is still down and hides the card
  // from locators, so the touch ends on the element found before.
  const card = await machineCard(page, MACHINES.aillio)
    .locator('ion-card')
    .elementHandle();
  await card!.dispatchEvent('touchstart');
  await page.clock.runFor(600);
  await card!.dispatchEvent('touchend');

  await expect(page.getByRole('dialog', { name: 'Edit' })).toBeVisible();
  await expect(editName(page)).toHaveValue(MACHINES.aillio);
});

test('a tap on a card and "Details" show the name and the note', async ({
  page,
}) => {
  await startWithRoastingMachines(page);
  const details = page.getByRole('dialog', { name: 'Roaster details' });

  for (const open of [
    () => machineCard(page, MACHINES.gene).locator('ion-card').click(),
    () => machineAction(page, MACHINES.gene, 'Details'),
  ]) {
    await open();
    await expect(details).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Roaster details' }),
    ).toBeVisible();
    await expect(page.getByText('Name:', { exact: true })).toBeVisible();
    await expect(
      page
        .locator('app-roasting-machine-detail')
        .getByText(MACHINES.gene, { exact: true }),
    ).toBeVisible();
    await expect(page.locator('app-roasting-machine-detail pre')).toHaveText(
      GENE_NOTE,
      { useInnerText: true },
    );
    // Neither the roasts nor a photo are shown.
    await expect(details.getByRole('checkbox')).toHaveCount(0);
    await page.getByRole('button', { name: 'Cancel' }).click();
    await dialogsClosed(page);
  }

  await machineAction(page, MACHINES.ikawa, 'Details');
  await expect(page.locator('app-roasting-machine-detail pre')).toHaveText('');
  await page.locator('ion-modal').getByRole('button', { name: 'Back' }).click();
  await dialogsClosed(page);
});
