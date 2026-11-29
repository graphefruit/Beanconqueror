import { expect, test } from './fixtures';
import { BEANS } from './support/bean-data';
import { dialogsClosed, showTab, storedBeans } from './support/beans';
import {
  createRoastingDataSet,
  machineAction,
  machineCard,
  machineNames,
  MACHINES,
  machineSegment,
  menuEntries,
  startWithRoastingMachines,
  storedMachine,
  storedMachines,
  storedRoastedBeans,
} from './support/roasting';
import { readStoredValue } from './support/stored-values';
import { toast } from './support/toast';

/**
 * Characterization of the menu of a roasting machine card as it works today: archiving and
 * deleting, which takes the machine out of the beans roasted on it.
 */

test('the menu offers archiving only for a current machine', async ({
  page,
}) => {
  await startWithRoastingMachines(page);

  expect(
    await menuEntries(
      page,
      machineCard(page, MACHINES.aillio),
      MACHINES.aillio,
    ),
  ).toEqual(['Details', 'Edit', 'Archive', 'Delete']);
  await showTab(machineSegment(page, 'Archive'));
  expect(
    await menuEntries(
      page,
      machineCard(page, MACHINES.behmor),
      MACHINES.behmor,
    ),
  ).toEqual(['Details', 'Edit', 'Delete']);
});

test('archiving a machine moves it to the archive and leaves the filters alone', async ({
  page,
}) => {
  const data = createRoastingDataSet();
  await startWithRoastingMachines(page, data);
  const aillio = data.ROASTING_MACHINES.find(
    (machine) => machine.name === MACHINES.aillio,
  )!;
  const settingsBefore = await readStoredValue<unknown[]>(page, 'SETTINGS');

  await machineAction(page, MACHINES.aillio, 'Archive');

  await expect(toast(page, 'Roaster archived')).toBeVisible();
  await dialogsClosed(page);
  expect(await machineNames(page)).toEqual([MACHINES.gene, MACHINES.ikawa]);
  expect(await storedMachine(page, MACHINES.aillio)).toEqual({
    ...aillio,
    finished: true,
    config: {
      ...aillio.config,
      rev: 1,
      updated_at: expect.any(Number),
      updated_by: expect.any(String),
    },
  });
  expect(await readStoredValue(page, 'SETTINGS')).toEqual(settingsBefore);

  await showTab(machineSegment(page, 'Archive'));
  expect(await machineNames(page)).toEqual([MACHINES.aillio, MACHINES.behmor]);
});

test('deleting a machine after a question takes it out of its beans and keeps them', async ({
  page,
}) => {
  const data = createRoastingDataSet();
  await startWithRoastingMachines(page, data);
  const aillio = data.ROASTING_MACHINES.find(
    (machine) => machine.name === MACHINES.aillio,
  )!;

  await machineAction(page, MACHINES.aillio, 'Delete');
  const question = page.getByRole('alertdialog');
  await expect(question).toHaveAccessibleName(
    'Are you sure? Delete roaster? All referenced roasted beans will be updated and will not be deleted',
  );
  await question.getByRole('button', { name: 'Yes' }).click();

  await expect(toast(page, 'Roaster deleted')).toBeVisible();
  await dialogsClosed(page);
  expect(await machineNames(page)).toEqual([MACHINES.gene, MACHINES.ikawa]);
  expect(await storedMachines(page)).toEqual(
    data.ROASTING_MACHINES.filter((machine) => machine !== aillio),
  );

  const beans = await storedBeans(page);
  expect(beans).toHaveLength(data.BEANS.length);
  for (const name of [BEANS.alpha, BEANS.blend]) {
    const [bean] = await storedRoastedBeans(page, name);
    expect(bean.bean_roast_information.roaster_machine).toBe('');
    // The link to the green bean stays.
    expect(bean.bean_roast_information.bean_uuid).toBe(
      data.GREEN_BEANS.find((green) => green.name === 'Brazil Cerrado')!.config
        .uuid,
    );
    expect(bean.config.rev).toBe(1);
  }
  // The other beans were not written.
  expect(
    beans.filter(
      (bean) => bean.name !== BEANS.alpha && bean.name !== BEANS.blend,
    ),
  ).toEqual(
    data.BEANS.filter(
      (bean) => bean.name !== BEANS.alpha && bean.name !== BEANS.blend,
    ),
  );
  await expect
    .poll(() => readStoredValue(page, 'DELETION_JOURNAL'))
    .toEqual([
      expect.objectContaining({
        collection: 'ROASTING_MACHINES',
        uuid: aillio.config.uuid,
      }),
    ]);
});

test('"No" keeps the machine', async ({ page }) => {
  const data = createRoastingDataSet();
  await startWithRoastingMachines(page, data);

  await machineAction(page, MACHINES.ikawa, 'Delete');
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'No' })
    .click();

  await dialogsClosed(page);
  expect(await machineNames(page)).toEqual([
    MACHINES.aillio,
    MACHINES.gene,
    MACHINES.ikawa,
  ]);
  expect(await storedMachines(page)).toEqual(data.ROASTING_MACHINES);
});
