import { expect, test } from './fixtures';
import { beanCardValue, showTab } from './support/beans';
import { headingOutline } from './support/headings';
import {
  createRoastingDataSet,
  machineCard,
  machineCards,
  machineNames,
  MACHINES,
  machineSegment,
  startWithRoastingMachines,
} from './support/roasting';

/**
 * Characterization of the roasting machine page as it works today: the tabs "Current" and
 * "Archive", the order of the cards and what a card shows about the beans roasted on a machine.
 */

const values = (page: Parameters<typeof machineCard>[0], name: string) => {
  const card = machineCard(page, name);
  return Promise.all(
    ['Number of roasts', 'Total weight roasted'].map(async (label) =>
      (await beanCardValue(card, label).innerText()).trim(),
    ),
  );
};

test('the machine page lists the current machines by name with their roasts', async ({
  page,
}) => {
  await startWithRoastingMachines(page);

  // In the stack of the profile tab since the own tab bar of roasting went.
  await expect(page).toHaveURL(/\/home\/profile\/roasting-machines$/);
  await expect(machineSegment(page, 'Current')).toHaveAttribute(
    'aria-selected',
    'true',
  );
  // Sorted by name, not in the stored order (Gene Café is stored first).
  expect(await machineNames(page)).toEqual([
    MACHINES.aillio,
    MACHINES.gene,
    MACHINES.ikawa,
  ]);
  expect(
    (await headingOutline(page)).filter(({ level }) => level <= 2),
  ).toEqual(
    expect.arrayContaining([
      { level: 1, name: 'Roasting Machines' },
      { level: 2, name: MACHINES.aillio },
      { level: 2, name: MACHINES.gene },
      { level: 2, name: MACHINES.ikawa },
    ]),
  );

  // The weight of the roasted beans counts, not the green bean weight (300 g + 1200 g).
  expect(await values(page, MACHINES.aillio)).toEqual(['2', '1,250']);
  expect(await values(page, MACHINES.gene)).toEqual(['0', '0']);
  expect(await values(page, MACHINES.ikawa)).toEqual(['0', '0']);
  // The card shows no note.
  await expect(
    machineCard(page, MACHINES.gene).getByText('Notes', { exact: true }),
  ).toHaveCount(0);

  await showTab(machineSegment(page, 'Archive'));
  expect(await machineNames(page)).toEqual([MACHINES.behmor]);
  expect(await values(page, MACHINES.behmor)).toEqual(['1', '250']);
});

test('the archive tab of the machines follows the setting for archived grinders', async ({
  page,
}) => {
  await startWithRoastingMachines(
    page,
    createRoastingDataSet({ show_archived_mills: false }),
  );

  await expect(machineSegment(page, 'Current')).toBeVisible();
  await expect(machineSegment(page, 'Archive')).toHaveCount(0);
  expect(await machineNames(page)).toEqual([
    MACHINES.aillio,
    MACHINES.gene,
    MACHINES.ikawa,
  ]);
});

test('an empty current tab says that no machine was added', async ({
  page,
}) => {
  const data = createRoastingDataSet();
  await startWithRoastingMachines(page, {
    ...data,
    ROASTING_MACHINES: data.ROASTING_MACHINES.filter(
      (machine) => machine.finished,
    ),
  });

  await expect(machineCards(page)).toHaveCount(0);
  await expect(page.getByText('You have not added a roaster')).toBeVisible();

  await showTab(machineSegment(page, 'Archive'));
  expect(await machineNames(page)).toEqual([MACHINES.behmor]);
});

test('an empty archive tab says that no machine was archived', async ({
  page,
}) => {
  const data = createRoastingDataSet();
  await startWithRoastingMachines(page, {
    ...data,
    ROASTING_MACHINES: data.ROASTING_MACHINES.filter(
      (machine) => !machine.finished,
    ),
  });

  await showTab(machineSegment(page, 'Archive'));
  await expect(machineCards(page)).toHaveCount(0);
  await expect(page.getByText('You have not archived a roaster')).toBeVisible();
});
