import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { dialogsClosed } from './support/beans';
import {
  createPreparationDataSet,
  preparationNames,
  PREPARATIONS,
  startWithPreparations,
  storedPreparations,
  toolChips,
  toolField,
} from './support/preparations';
import { readStoredValue } from './support/stored-values';
import { toast } from './support/toast';

/**
 * Characterization of adding a preparation method as it works today: a sheet of the known types
 * and "Add custom method", then a second sheet for name, style and tools. A new method is stored
 * at the end, so it comes last on the unsorted page.
 */

interface StoredParameters {
  manage_parameters: Record<string, boolean>;
  default_last_coffee_parameters: Record<string, boolean>;
}

/** The name field of the second sheet. */
const addName = (page: Page) =>
  page
    .locator('preparation-add-type')
    .getByRole('textbox', { name: 'Name*', disabled: false });

async function chooseType(page: Page, type: string): Promise<void> {
  await page.getByRole('button', { name: 'Add preparation method' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Add preparation method' }),
  ).toBeVisible();
  await page.getByRole('button', { name: type, exact: true }).click();
  // A trial click waits until the sheet has finished sliding in.
  await page.getByRole('button', { name: 'Save' }).click({ trial: true });
}

test('the type sheet offers the known types, the machines and a custom method', async ({
  page,
}) => {
  await startWithPreparations(page);
  await page.getByRole('button', { name: 'Add preparation method' }).click();

  // Ionic puts the content of a dialog into it through a slot, so it is found by element.
  const types = page.locator('preparation-add ion-card');
  const typeNames = async () =>
    (await types.allInnerTexts()).map((name) => name.trim());
  await expect(types.first()).toHaveText('Add custom method');
  await expect
    .poll(typeNames)
    .toEqual(
      expect.arrayContaining([
        'Meticulous',
        'Sanremo YOU',
        'V60',
        'Chemex',
        'Espresso Machine',
        'French Press',
      ]),
    );
  const names = await typeNames();
  expect(names.length).toBe(new Set(names).size);

  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await dialogsClosed(page);
  await expect.poll(() => storedPreparations(page)).toHaveLength(4);
});

test('a known type is added with its name, style and tools', async ({
  page,
}) => {
  const data = createPreparationDataSet();
  await startWithPreparations(page, data);

  await chooseType(page, 'Chemex');
  // The second sheet has neither a title nor a name.
  await expect(page.getByRole('dialog')).toHaveAccessibleName('');
  await expect(addName(page)).toHaveAccessibleName('Name*');
  await expect(addName(page)).toHaveValue('Chemex');
  await expect(
    page.getByRole('button', { name: /^Preparation style\*, / }),
  ).toHaveAccessibleName('Preparation style*, Pourover');

  // Enter and the button add a tool; an empty name or one already there adds nothing.
  await toolField(page).fill('Paper');
  await toolField(page).press('Enter');
  await toolField(page).fill('Metal');
  await page.getByRole('button', { name: 'Add tool' }).click();
  await page.getByRole('button', { name: 'Add tool' }).click();
  await toolField(page).fill('Cloth');
  await page.getByRole('button', { name: 'Add tool' }).click();
  await expect
    .poll(() => toolChips(page, 'preparation-add-type'))
    .toEqual(['Paper', 'Metal', 'Cloth']);
  // A tap on a chip removes the tool.
  await page.getByRole('button', { name: 'Remove tool: Metal' }).click();
  await expect
    .poll(() => toolChips(page, 'preparation-add-type'))
    .toEqual(['Paper', 'Cloth']);
  await addName(page).fill('Chemex 6 cups');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(
    toast(page, 'Preparation method added successfully'),
  ).toBeVisible();
  await dialogsClosed(page);
  await expect
    .poll(() => preparationNames(page))
    .toEqual([
      PREPARATIONS.v60,
      PREPARATIONS.espresso,
      PREPARATIONS.jebena,
      'Chemex 6 cups',
    ]);

  const device = await readStoredValue<{ device_id: string }>(page, 'DEVICE');
  await expect
    .poll(() => storedPreparations(page))
    .toHaveLength(data.PREPARATION.length + 1);
  const stored = await storedPreparations(page);
  expect(stored.slice(0, -1)).toEqual(data.PREPARATION);
  const added = stored.at(-1)!;
  expect(added).toMatchObject({
    name: 'Chemex 6 cups',
    note: '',
    type: 'CHEMEX',
    style_type: 'POUR OVER',
    finished: false,
    use_custom_parameters: false,
    attachments: [],
    tools: [
      {
        name: 'Paper',
        archived: false,
        config: {
          uuid: expect.any(String),
          unix_timestamp: expect.any(Number),
        },
      },
      {
        name: 'Cloth',
        archived: false,
        config: {
          uuid: expect.any(String),
          unix_timestamp: expect.any(Number),
        },
      },
    ],
    config: {
      uuid: expect.any(String),
      unix_timestamp: expect.any(Number),
      created_at: expect.any(Number),
      updated_at: expect.any(Number),
      rev: 1,
      updated_by: device?.device_id,
    },
  });
  // A method that is not an espresso starts without the time of the first drop.
  const parameters = added as unknown as StoredParameters;
  expect(parameters.manage_parameters.coffee_first_drip_time).toBe(false);
  expect(parameters.default_last_coffee_parameters.coffee_first_drip_time).toBe(
    false,
  );
});

test('an espresso method asks for the beverage instead of the water', async ({
  page,
}) => {
  await startWithPreparations(page);

  await chooseType(page, 'Espresso Machine');
  await expect(
    page.getByRole('button', { name: /^Preparation style\*, / }),
  ).toHaveAccessibleName('Preparation style*, Espresso');
  await page.getByRole('button', { name: 'Save' }).click();
  await dialogsClosed(page);

  await expect.poll(() => storedPreparations(page)).toHaveLength(5);
  const added = (await storedPreparations(page)).at(
    -1,
  ) as unknown as StoredParameters & { name: string; type: string };
  expect([added.name, added.type]).toEqual(['Espresso Machine', 'PORTAFILTER']);
  expect(added.manage_parameters.brew_beverage_quantity).toBe(true);
  expect(added.manage_parameters.brew_quantity).toBe(false);
  expect(added.default_last_coffee_parameters.brew_beverage_quantity).toBe(
    true,
  );
  expect(added.default_last_coffee_parameters.brew_quantity).toBe(false);
});

test('a custom method needs a name; cancel adds nothing', async ({ page }) => {
  const data = createPreparationDataSet();
  await startWithPreparations(page, data);

  await chooseType(page, 'Add custom method');
  await expect(addName(page)).toHaveValue('');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(addName(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(
    page.locator('preparation-add-type').getByText('Please enter a name.'),
  ).toBeVisible();
  await expect.poll(() => storedPreparations(page)).toEqual(data.PREPARATION);

  // Cancel goes back to the types.
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Add preparation method' }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Add custom method' }).click();
  await page.getByRole('button', { name: 'Save' }).click({ trial: true });
  await addName(page).fill('Ibrik');
  await page.getByRole('button', { name: 'Save' }).click();
  await dialogsClosed(page);
  await expect
    .poll(() => storedPreparations(page))
    .toHaveLength(data.PREPARATION.length + 1);
  const added = (await storedPreparations(page)).at(-1)!;
  expect([added.name, added.type, added.style_type]).toEqual([
    'Ibrik',
    'CUSTOM_PREPARATION',
    // The style the app presets for every type it has no style for.
    'ESPRESSO',
  ]);
});
