import { expect, test } from './fixtures';
import { BEANS } from './support/bean-data';
import { dialogsClosed } from './support/beans';
import { sheetEntryNames } from './support/list-cards';
import {
  createRoastingDataSet,
  machineAction,
  machineArchiveRow,
  machineCard,
  machineCardButton,
  machineDetailPage,
  machineDialog,
  machineFacts,
  machineNames,
  MACHINES,
  machineSubline,
  openMachineCard,
  roastRows,
  startWithRoastingMachines,
  storedMachine,
  storedMachines,
  storedRoastedBeans,
} from './support/roasting';
import { toast, toastButton, toastRunsOut } from './support/toast';

/**
 * The roasting machines in the profile: the list of the equipment, the detail with the roasts of
 * a machine counted as at the green bean, the one form to add one, and deleting with Undo, after
 * which the roasted beans keep their roast without the machine.
 */

const AILLIO_DELETED = `“${MACHINES.aillio}” deleted · 2 roasts without a machine`;

test('the profile leads to the machines, used last first, and Details to the roasts of one', async ({
  page,
}) => {
  await startWithRoastingMachines(page);

  // Aillio roasted last; the machines never used follow by name.
  expect(await machineNames(page)).toEqual([
    MACHINES.aillio,
    MACHINES.gene,
    MACHINES.ikawa,
  ]);
  const aillio = await machineSubline(machineCard(page, MACHINES.aillio));
  expect(aillio[0]).toBe('2 roasts');
  expect(aillio[1]).toMatch(/^last /);
  expect(await machineSubline(machineCard(page, MACHINES.gene))).toEqual([
    '0 roasts',
  ]);
  await expect(machineArchiveRow(page)).toHaveAccessibleName(
    'Archive, 1 roasting machine',
  );
  // Few machines have no search yet, but sorting and filtering in the bar.
  await expect(
    page.getByRole('searchbox', { name: 'Search roasting machines' }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('banner').filter({ visible: true }).getByRole('button', {
      name: 'Sort and filter, sorted by Last used, Newest first',
    }),
  ).toBeVisible();

  await openMachineCard(page, MACHINES.aillio);
  // The green bean weight of both roasts counts: 300 g and 1,200 g.
  expect(await machineFacts(machineCard(page, MACHINES.aillio))).toEqual([
    'Roast quantity: 1,500 g green beans',
  ]);
  await machineCard(page, MACHINES.aillio)
    .getByRole('button', { name: 'Details', exact: true })
    .click();

  const detail = machineDetailPage(page);
  await expect(
    detail.getByRole('heading', { level: 1, name: MACHINES.aillio }),
  ).toBeVisible();
  await expect(
    detail.getByRole('heading', { level: 1, name: 'Roasting machine' }),
  ).toBeAttached();
  await expect(roastRows(detail)).toHaveCount(2);
  await expect(roastRows(detail).first()).toContainText('Brazil Cerrado');
  await expect(
    detail.getByRole('button', { name: 'Edit roasting machine' }),
  ).toBeVisible();

  await detail.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(machineCardButton(page, MACHINES.aillio)).toBeVisible();
});

test('the archive of the machines starts with the setting of the grinders', async ({
  page,
}) => {
  await startWithRoastingMachines(
    page,
    createRoastingDataSet({ show_archived_mills: false }),
  );

  await expect(machineCardButton(page, MACHINES.aillio)).toBeVisible();
  await expect(machineArchiveRow(page)).toHaveCount(0);
});

test('the archive of the machines follows its own setting', async ({
  page,
}) => {
  await startWithRoastingMachines(
    page,
    createRoastingDataSet({
      show_archived_mills: false,
      show_archived_roasting_machines: true,
    }),
  );
  await machineArchiveRow(page).click();
  await expect.poll(() => machineNames(page)).toEqual([MACHINES.behmor]);
  await expect(
    page.getByRole('button', { name: /^Sort and filter, .*, 1 filter set$/ }),
  ).toHaveCount(1);
  await openMachineCard(page, MACHINES.behmor);
  await expect(
    machineCard(page, MACHINES.behmor).getByRole('button', {
      name: 'Unarchive',
      exact: true,
    }),
  ).toBeVisible();
});

test('one form adds a machine, which needs a name', async ({ page }) => {
  await startWithRoastingMachines(page);

  await page.getByRole('button', { name: 'Add roasting machine' }).click();
  const form = machineDialog(page, 'New roasting machine');
  await expect(form).toBeVisible();
  await form.getByRole('button', { name: 'Save', exact: true }).click();
  const name = form.getByRole('textbox', { name: /^Name/ });
  await expect(name).toHaveAccessibleDescription('Please enter a name.');
  await expect(name).toBeFocused();

  await name.fill('Hottop KN-8828B');
  await form.getByRole('textbox', { name: 'Notes' }).fill('Drum 250 g');
  await form.getByRole('button', { name: 'Save', exact: true }).click();
  await dialogsClosed(page);

  await expect.poll(() => machineNames(page)).toContain('Hottop KN-8828B');
  expect(await storedMachine(page, 'Hottop KN-8828B')).toEqual(
    expect.objectContaining({ note: 'Drum 250 g', finished: false }),
  );
});

test('a machine is deleted without a question once Undo is gone, the roasted beans keep their roast', async ({
  page,
}) => {
  const data = createRoastingDataSet();
  await startWithRoastingMachines(page, data);
  const before = await storedRoastedBeans(page, BEANS.alpha);

  await machineAction(page, MACHINES.aillio, 'Delete');
  await expect(toast(page, AILLIO_DELETED)).toBeVisible();
  await toastButton(page, AILLIO_DELETED, 'Undo').click();
  await expect.poll(() => machineNames(page)).toContain(MACHINES.aillio);
  expect(await storedMachines(page)).toEqual(data.ROASTING_MACHINES);

  await machineAction(page, MACHINES.aillio, 'Delete');
  await expect(toast(page, AILLIO_DELETED)).toBeVisible();
  expect(await machineNames(page)).not.toContain(MACHINES.aillio);
  // Nothing is deleted while Undo is offered.
  expect(await storedMachines(page)).toEqual(data.ROASTING_MACHINES);
  await toastRunsOut(page, AILLIO_DELETED);

  await expect
    .poll(async () =>
      (await storedMachines(page)).map((machine) => machine.name),
    )
    .not.toContain(MACHINES.aillio);
  const [alpha] = await storedRoastedBeans(page, BEANS.alpha);
  expect(alpha.bean_roast_information).toEqual({
    ...before[0].bean_roast_information,
    roaster_machine: '',
  });
});

test('the sheet of a machine offers details and edit, then archive and delete', async ({
  page,
}) => {
  await startWithRoastingMachines(page);

  await openMachineCard(page, MACHINES.gene);
  await machineCard(page, MACHINES.gene)
    .getByRole('button', { name: `More actions for ${MACHINES.gene}` })
    .click();
  expect(await sheetEntryNames(page)).toEqual([
    'Details',
    'Edit',
    'Archive',
    'Delete',
  ]);
  await page.keyboard.press('Escape');
  await dialogsClosed(page);
});
