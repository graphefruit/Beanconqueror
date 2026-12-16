import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { BEANS } from './support/bean-data';
import {
  BEAN_TEST_NOW,
  beanAction,
  beanCardValue,
  dialogsClosed,
  findBean,
  openBeansTab,
  showTab,
} from './support/beans';
import { openFromProfile } from './support/profile';
import {
  createRoastingDataSet,
  machineCard,
  MACHINES,
  openRoastingMachinePage,
  storedRoastedBeans,
  type RoastingDataSet,
} from './support/roasting';
import { seedDatabase } from './support/seed';

/**
 * Choosing a roasting machine: the chooser behind the row "Roasting machine" of the roast mask,
 * opened with "Edit roast" on the bean page of a bean roasted from a green bean.
 */

const machineSelect = (page: Page) =>
  page.getByRole('button', { name: /^Roasting machine/ });

async function editBeanRoast(
  page: Page,
  data: RoastingDataSet,
  name: string,
): Promise<void> {
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, data);
  await page.goto('/');
  await openBeansTab(page);
  await findBean(page, name);
  await beanAction(page, name, 'Edit');
  // A trial click waits until the dialog has finished sliding in.
  await page.getByRole('button', { name: 'Save' }).click({ trial: true });
}

/** Opens the roast mask from the bean page. */
async function openRoast(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^Edit roast/ }).click();
  await expect(machineSelect(page)).toBeVisible();
}

/** Saves the roast, then leaves the bean page unchanged. */
async function saveRoast(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: /^Edit roast/ })).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await dialogsClosed(page);
}

/** The name of the row of the machine with its value. */
const machineName = (name: string) =>
  new RegExp(`^Roasting machine,? ${name}$`);

/** Opens the chooser; a tap during the tab change can get lost, so it is repeated. */
async function openChooser(page: Page): Promise<void> {
  await expect(async () => {
    if (await machineSelect(page).isVisible()) {
      await machineSelect(page).dispatchEvent('click');
    }
    await expect(page.locator('app-roasting-machine-modal-select')).toBeVisible(
      { timeout: 3000 },
    );
  }).toPass();
}

const uuidOf = (data: RoastingDataSet, name: string) =>
  data.ROASTING_MACHINES.find((machine) => machine.name === name)!.config.uuid;

test('the chooser offers the machines in the stored order, archived ones on their own tab', async ({
  page,
}) => {
  const data = createRoastingDataSet();
  await editBeanRoast(page, data, BEANS.alpha);
  await openRoast(page);
  await expect(machineSelect(page)).toHaveAccessibleName(
    machineName(MACHINES.aillio),
  );

  await openChooser(page);
  await expect(
    page.getByRole('dialog', { name: 'Choose roaster' }),
  ).toBeVisible();
  // Ionic puts the content of a dialog into it through a slot, so it is found by element.
  const chooser = page.locator('app-roasting-machine-modal-select');
  const tabs = chooser.getByRole('tab');
  await expect(tabs).toHaveCount(2);
  await expect(tabs.nth(0)).toHaveAccessibleName('Current');
  await expect(tabs.nth(1)).toHaveAccessibleName('Archive');
  const radios = chooser.getByRole('radio');
  // Not sorted: the order in which the machines were stored.
  await expect(radios).toHaveCount(3);
  for (const [i, name] of [
    MACHINES.gene,
    MACHINES.aillio,
    MACHINES.ikawa,
  ].entries()) {
    await expect(radios.nth(i)).toHaveAccessibleName(name);
  }
  await expect(
    chooser.getByRole('radio', { name: MACHINES.aillio }),
  ).toBeChecked();

  await showTab(chooser.getByRole('tab', { name: 'Archive' }));
  await expect(chooser.getByRole('radio')).toHaveCount(1);
  await expect(chooser.getByRole('radio')).toHaveAccessibleName(
    MACHINES.behmor,
  );

  // Cancel keeps the machine.
  await chooser.getByRole('button', { name: 'Cancel' }).click();
  await expect(chooser).toHaveCount(0);
  await expect(machineSelect(page)).toHaveAccessibleName(
    machineName(MACHINES.aillio),
  );
});

test('a chosen machine is stored with the bean', async ({ page }) => {
  const data = createRoastingDataSet();
  await editBeanRoast(page, data, BEANS.alpha);
  await openRoast(page);

  await openChooser(page);
  const chooser = page.locator('app-roasting-machine-modal-select');
  await chooser.getByRole('radio', { name: MACHINES.gene }).click();
  await chooser.getByRole('button', { name: 'Choose' }).click();
  await expect(chooser).toHaveCount(0);
  await expect(machineSelect(page)).toHaveAccessibleName(
    machineName(MACHINES.gene),
  );

  // An archived machine can be chosen as well.
  await openChooser(page);
  await showTab(chooser.getByRole('tab', { name: 'Archive' }));
  await chooser.getByRole('radio', { name: MACHINES.behmor }).click();
  await chooser.getByRole('button', { name: 'Choose' }).click();
  await expect(machineSelect(page)).toHaveAccessibleName(
    machineName(MACHINES.behmor),
  );
  await saveRoast(page);

  const [bean] = await storedRoastedBeans(page, BEANS.alpha);
  expect(bean.bean_roast_information.roaster_machine).toBe(
    uuidOf(data, MACHINES.behmor),
  );
});

test('without archived machines the chooser has no archive tab', async ({
  page,
}) => {
  const data = createRoastingDataSet();
  await editBeanRoast(
    page,
    {
      ...data,
      ROASTING_MACHINES: data.ROASTING_MACHINES.filter(
        (machine) => !machine.finished,
      ),
    },
    BEANS.alpha,
  );
  await openRoast(page);

  await openChooser(page);
  const chooser = page.locator('app-roasting-machine-modal-select');
  await expect(chooser.getByRole('tab')).toHaveCount(1);
  await expect(chooser.getByRole('tab')).toHaveAccessibleName('Current');
});

test('only a bean roasted from a green bean offers "Edit roast"', async ({
  page,
}) => {
  await editBeanRoast(page, createRoastingDataSet(), BEANS.ethiopia);

  await expect(page.getByRole('button', { name: /^Edit roast/ })).toHaveCount(
    0,
  );
  await page.getByRole('button', { name: 'Close' }).click();
  await dialogsClosed(page);
});

test('the machine page counts a bean on its new machine', async ({ page }) => {
  const data = createRoastingDataSet();
  await editBeanRoast(page, data, BEANS.alpha);
  await openRoast(page);
  await openChooser(page);
  const chooser = page.locator('app-roasting-machine-modal-select');
  await chooser.getByRole('radio', { name: MACHINES.ikawa }).click();
  await chooser.getByRole('button', { name: 'Choose' }).click();
  await saveRoast(page);

  await openFromProfile(page, 'Green beans');
  await openRoastingMachinePage(page);
  const roasts = (name: string) =>
    beanCardValue(machineCard(page, name), 'Number of roasts');
  await expect(roasts(MACHINES.aillio)).toHaveText('1');
  await expect(roasts(MACHINES.ikawa)).toHaveText('1');
});
