import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { dialogsClosed, showTab } from './support/beans';
import {
  backToBrews,
  brewAction,
  chooseInBrewSelect,
  openBrewParameterPage,
  saveBrew,
  setParameter,
  showBrewsTab,
} from './support/brew-form';
import { startWithFirstBrew } from './support/first-brew';
import {
  createPreparationDataSet,
  createPreparationDataSetWithTools,
  preparationAction,
  preparationField,
  PREPARATIONS,
  seededPreparation,
  startAppWith,
  startWithPreparations,
  storedPreparation,
  storedPreparationSettings,
  toolChips,
  TOOLS,
  toolUuid,
} from './support/preparations';
import { readStoredValue } from './support/stored-values';
import { toast } from './support/toast';

interface StoredConfig {
  uuid: string;
  rev?: number;
  updated_at?: number;
}

interface StoredBrew {
  config: StoredConfig;
  method_of_preparation_tools: string[];
}

interface StoredPreparation {
  config: StoredConfig;
  tools: Array<{ name: string; config: StoredConfig }>;
}

// Setup plus several page changes; under parallel load this can exceed the
// default 30 s.
test.describe.configure({ timeout: 60_000 });

const toolsField = (page: Page) =>
  page.getByRole('textbox', { name: 'Preparation tools' });

/** Opens the edit dialog of the V60 on the preparation methods page. */
async function editPreparationMethod(page: Page): Promise<void> {
  await page
    .locator('preparation')
    .getByRole('button', { name: /^More actions for / })
    .click();
  await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
  await expect(toolsField(page)).toBeVisible();
}

/**
 * Picks a tool in the brew form. Like the other choosers of the brew form, a
 * tap during the form's animation can get lost, so it is repeated until the
 * chooser shows up.
 */
async function chooseTool(page: Page, tool: string): Promise<void> {
  const select = page.getByRole('button', { name: /^Preparation tools, / });
  const checkbox = page.getByRole('checkbox', { name: tool });
  await expect(async () => {
    if ((await page.getByRole('dialog').count()) < 2) {
      await select.click({ force: true });
    }
    await expect(checkbox).toBeVisible({ timeout: 5000 });
  }).toPass({ timeout: 20_000 });
  await checkbox.click();
  await page.getByRole('button', { name: 'Choose', exact: true }).click();
  await expect(
    page.getByRole('button', { name: `Preparation tools, ${tool}` }),
  ).toBeVisible();
}

test('deleting a preparation tool removes it from the brews that used it', async ({
  page,
}) => {
  await startWithFirstBrew(page);
  await openBrewParameterPage(page, 'Manage parameters');
  await setParameter(page, 'Preparation tools', true);
  await backToBrews(page);

  await page.getByRole('tab', { name: 'Profile' }).click();
  await page.getByRole('button', { name: /^Preparation methods/ }).click();
  await editPreparationMethod(page);
  await toolsField(page).fill('Scale');
  await page.getByRole('button', { name: 'Add tool' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await showBrewsTab(page);
  await brewAction(page, 'Edit');
  await chooseTool(page, 'Scale');
  await saveBrew(page);

  const [preparation] =
    (await readStoredValue<StoredPreparation[]>(page, 'PREPARATION')) ?? [];
  const [brew] = (await readStoredValue<StoredBrew[]>(page, 'BREWS')) ?? [];
  if (!preparation || !brew) {
    throw new Error('Expected a stored preparation method and brew');
  }
  const [tool] = preparation.tools;
  expect(tool?.name).toBe('Scale');
  expect(brew.method_of_preparation_tools).toEqual([tool.config.uuid]);

  // The tab still shows the preparation methods page.
  await page.getByRole('tab', { name: 'Profile' }).click();
  await editPreparationMethod(page);
  await page.getByText('Scale', { exact: true }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  const confirm = page.getByRole('alertdialog');
  await confirm.getByRole('button', { name: 'Yes' }).click();
  await expect(confirm).toBeHidden();
  await expect(page.getByText('Scale', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await expect
    .poll(async () => {
      const [stored] =
        (await readStoredValue<StoredBrew[]>(page, 'BREWS')) ?? [];
      return stored?.method_of_preparation_tools;
    })
    .toEqual([]);
  const [storedBrew] =
    (await readStoredValue<StoredBrew[]>(page, 'BREWS')) ?? [];
  expect(storedBrew.config.rev).toBe(brew.config.rev! + 1);
  expect(storedBrew.config.updated_at).toBeGreaterThan(brew.config.updated_at!);

  const [storedPreparation] =
    (await readStoredValue<StoredPreparation[]>(page, 'PREPARATION')) ?? [];
  expect(storedPreparation.tools).toEqual([]);
  expect(storedPreparation.config.rev).toBe(preparation.config.rev! + 1);
});

/** Opens the edit dialog of a method of the preparation data set. */
async function openEdit(page: Page, name: string): Promise<void> {
  await preparationAction(page, name, 'Edit');
  await expect(toolsField(page)).toBeVisible();
}

/** The tool chips of the edit dialog: the current ones, then the archived ones. */
const editChips = (page: Page) => toolChips(page, 'preparation-edit');

async function openToolSheet(page: Page, tool: string): Promise<void> {
  await page.getByRole('button', { name: `Edit tool: ${tool}` }).click();
  // A trial click waits until the sheet has finished sliding in.
  await page
    .locator('app-preparation-edit-tool')
    .getByRole('button', { name: 'Save' })
    .click({ trial: true });
}

const toolSheet = (page: Page) => page.locator('app-preparation-edit-tool');

test('the edit dialog lists the current tools before the archived ones', async ({
  page,
}) => {
  await startWithPreparations(page);

  await openEdit(page, PREPARATIONS.v60);
  expect(await editChips(page)).toEqual([
    TOOLS.paper,
    TOOLS.metal,
    TOOLS.cloth,
  ]);
  await expect(page.getByText('Archived tools', { exact: true })).toBeVisible();
  await expect(
    page.locator('preparation-edit ion-chip').last(),
  ).toHaveAccessibleName(`Edit tool: ${TOOLS.cloth}`);
});

test('a tool sheet stores the tool at once, without the other changes of the dialog', async ({
  page,
}) => {
  const data = createPreparationDataSet();
  await startWithPreparations(page, data);
  const v60 = seededPreparation(data, PREPARATIONS.v60);

  await openEdit(page, PREPARATIONS.v60);
  await preparationField(page, 'Name*').fill('V60 changed');
  await openToolSheet(page, TOOLS.paper);
  await expect(
    toolSheet(page).getByRole('textbox', { name: 'Name', disabled: false }),
  ).toHaveValue(TOOLS.paper);
  await toolSheet(page)
    .getByRole('textbox', { name: 'Name', disabled: false })
    .fill('Paper filter 02');
  await toolSheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(toast(page, 'Preparation tool edited')).toBeVisible();
  await expect(toolSheet(page)).toHaveCount(0);

  // The dialog shows the new name and keeps its own changes.
  expect(await editChips(page)).toEqual([
    'Paper filter 02',
    TOOLS.metal,
    TOOLS.cloth,
  ]);
  await expect(preparationField(page, 'Name*')).toHaveValue('V60 changed');
  const stored = await storedPreparation(page, PREPARATIONS.v60);
  expect(stored?.tools.map((tool) => tool.name)).toEqual([
    'Paper filter 02',
    TOOLS.metal,
    TOOLS.cloth,
  ]);
  expect(stored?.tools[0].config.uuid).toBe(v60.tools[0].config.uuid);

  // Cancel drops the name, not the tool.
  await page.getByRole('button', { name: 'Cancel' }).click();
  await dialogsClosed(page);
  const after = await storedPreparation(page, PREPARATIONS.v60);
  expect(after?.tools[0].name).toBe('Paper filter 02');
  expect(after?.config.rev).toBe(1);
});

test('a tool without a name is not stored', async ({ page }) => {
  const data = createPreparationDataSet();
  await startWithPreparations(page, data);

  await openEdit(page, PREPARATIONS.v60);
  await openToolSheet(page, TOOLS.metal);
  const name = toolSheet(page).getByRole('textbox', {
    name: 'Name',
    disabled: false,
  });
  await name.fill('');
  await toolSheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  await expect(toolSheet(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(toolSheet(page)).toHaveCount(0);
  expect(await storedPreparation(page, PREPARATIONS.v60)).toEqual(
    seededPreparation(data, PREPARATIONS.v60),
  );
});

test('archiving and restoring a tool is stored at once', async ({ page }) => {
  await startWithPreparations(page);

  await openEdit(page, PREPARATIONS.v60);
  await openToolSheet(page, TOOLS.metal);
  await toolSheet(page).getByRole('button', { name: 'Archive' }).click();
  await expect(toolSheet(page)).toHaveCount(0);
  // The archived tools come last, in the order they are stored.
  expect(await editChips(page)).toEqual([
    TOOLS.paper,
    TOOLS.metal,
    TOOLS.cloth,
  ]);
  await expect(
    page.locator('preparation-edit ion-chip').first(),
  ).toHaveAccessibleName(`Edit tool: ${TOOLS.paper}`);
  const archived = await storedPreparation(page, PREPARATIONS.v60);
  expect(archived?.tools.map((tool) => [tool.name, tool.archived])).toEqual([
    [TOOLS.paper, false],
    [TOOLS.metal, true],
    [TOOLS.cloth, true],
  ]);

  await openToolSheet(page, TOOLS.cloth);
  await expect(
    toolSheet(page).getByRole('button', { name: 'Archive' }),
  ).toHaveCount(0);
  await toolSheet(page).getByRole('button', { name: 'Restore' }).click();
  await expect(toolSheet(page)).toHaveCount(0);
  const restored = await storedPreparation(page, PREPARATIONS.v60);
  expect(restored?.tools.map((tool) => [tool.name, tool.archived])).toEqual([
    [TOOLS.paper, false],
    [TOOLS.metal, true],
    [TOOLS.cloth, false],
  ]);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await dialogsClosed(page);
});

test('the sorted tools are stored with "Save" of the dialog', async ({
  page,
}) => {
  const data = createPreparationDataSet();
  await startWithPreparations(page, data);
  const sortedNames = async () =>
    (
      await page.locator('app-preparation-sort-tools ion-label').allInnerTexts()
    ).map((label) => label.replace(/\s+/g, ' ').trim());

  for (const leave of ['Cancel', 'Save'] as const) {
    await openEdit(page, PREPARATIONS.v60);
    await page.getByRole('button', { name: 'Sort preparation tools' }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Sort preparation tools' }),
    ).toBeVisible();
    expect(await sortedNames()).toEqual([
      TOOLS.paper,
      TOOLS.metal,
      `(Archived) - ${TOOLS.cloth}`,
    ]);
    await page.getByRole('button', { name: `Move ${TOOLS.cloth} up` }).click();
    await page.getByRole('button', { name: `Move ${TOOLS.cloth} up` }).click();
    await expect
      .poll(sortedNames)
      .toEqual([`(Archived) - ${TOOLS.cloth}`, TOOLS.paper, TOOLS.metal]);
    await page
      .getByRole('button', { name: 'Back', exact: true })
      .last()
      .click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Edit preparation method' }),
    ).toBeVisible();
    await page.getByRole('button', { name: leave }).click();
    await dialogsClosed(page);
    if (leave === 'Cancel') {
      expect(await storedPreparation(page, PREPARATIONS.v60)).toEqual(
        seededPreparation(data, PREPARATIONS.v60),
      );
    }
  }

  expect(
    (await storedPreparation(page, PREPARATIONS.v60))?.tools.map(
      (tool) => tool.name,
    ),
  ).toEqual([TOOLS.cloth, TOOLS.paper, TOOLS.metal]);
});

test('the brew form offers the tools of the chosen method, the archived ones in a tab', async ({
  page,
}) => {
  const data = createPreparationDataSetWithTools();
  await startAppWith(page, data);
  await page
    .getByRole('button', { name: 'Add brew' })
    .filter({ visible: true })
    .click();
  // First by language; its own parameters leave the tools out.
  await expect(
    page.getByRole('button', { name: /^Preparation method, / }),
  ).toHaveAccessibleName(`Preparation method, ${PREPARATIONS.jebena}`);
  await expect(
    page.getByRole('button', { name: /^Preparation tools, / }),
  ).toHaveCount(0);

  await chooseInBrewSelect(page, 'Preparation method', PREPARATIONS.v60);
  const select = page.getByRole('button', { name: /^Preparation tools, / });
  const chooser = page.locator('preparation-tool-modal-select');
  await expect(async () => {
    if ((await page.getByRole('dialog').count()) < 2) {
      await select.click({ force: true });
    }
    await expect(chooser.getByRole('checkbox').first()).toBeVisible({
      timeout: 5000,
    });
  }).toPass({ timeout: 20_000 });
  await expect(
    page.getByRole('dialog', { name: 'Please choose your preparation tools' }),
  ).toBeVisible();
  await expect(chooser.getByRole('checkbox')).toHaveCount(2);
  await expect(chooser.locator('.choice-label')).toHaveText([
    TOOLS.paper,
    TOOLS.metal,
  ]);
  // The search narrows the tools of the tab.
  await chooser.getByRole('searchbox', { name: 'Search tools' }).fill('metal');
  await expect(chooser.locator('.choice-label')).toHaveText([TOOLS.metal]);
  await chooser.getByRole('searchbox', { name: 'Search tools' }).fill('');
  await expect(chooser.locator('.choice-label')).toHaveText([
    TOOLS.paper,
    TOOLS.metal,
  ]);
  await chooser.getByRole('checkbox', { name: TOOLS.metal }).click();

  await showTab(chooser.getByRole('tab', { name: 'Archive' }));
  await expect(chooser.locator('.choice-label')).toHaveText([TOOLS.cloth]);
  await chooser.getByRole('checkbox', { name: TOOLS.cloth }).click();
  await chooser.getByRole('button', { name: 'Choose', exact: true }).click();
  await expect(chooser).toHaveCount(0);
  // In the order of the tools, not of the taps.
  await expect(
    page.getByRole('button', { name: /^Preparation tools, / }),
  ).toHaveAccessibleName(`Preparation tools, ${TOOLS.metal}, ${TOOLS.cloth}`);

  await saveBrew(page);
  const brews = (await readStoredValue<StoredBrew[]>(page, 'BREWS')) ?? [];
  const added = brews.find(
    (brew) =>
      !data.BREWS.some((seeded) => seeded.config.uuid === brew.config.uuid),
  );
  expect(added?.method_of_preparation_tools).toEqual([
    toolUuid(2),
    toolUuid(3),
  ]);
});

test('the brew filter chooses tools of the chosen methods', async ({
  page,
}) => {
  await startAppWith(page);
  await page.getByRole('tab', { name: /^Brews/ }).click();
  await page
    .getByRole('button', { name: 'Filter brews' })
    .filter({ visible: true })
    .click();
  const tools = page.locator('ion-select[appentitypicker="preparation-tool"]');
  // Only once a chosen method has tools.
  await expect(
    page.locator('ion-select[appentitypicker="preparation"]'),
  ).toBeVisible();
  await expect(tools).toHaveCount(0);

  await page.locator('ion-select[appentitypicker="preparation"]').click();
  const methods = page.locator('preparation-modal-select');
  await methods
    .getByRole('checkbox', { name: new RegExp(`^${PREPARATIONS.v60}`) })
    .click();
  await methods.getByRole('button', { name: 'Choose', exact: true }).click();
  await expect(methods).toHaveCount(0);
  await expect(tools).toBeVisible();

  await tools.click();
  const chooser = page.locator('preparation-tool-modal-select');
  // The filter shows the archived tools as well.
  await expect(chooser.getByRole('tab')).toHaveCount(2);
  await expect(chooser.locator('.choice-label')).toHaveText([
    TOOLS.paper,
    TOOLS.metal,
  ]);
  await chooser.getByRole('checkbox', { name: TOOLS.paper }).click();
  await chooser.getByRole('button', { name: 'Choose', exact: true }).click();
  await expect(chooser).toHaveCount(0);
  await expect(tools).toContainText(TOOLS.paper);

  await page.getByRole('button', { name: 'Apply filter' }).click();
  await dialogsClosed(page);
  await expect
    .poll(async () => (await storedPreparationSettings(page)).brew_filter.OPEN)
    .toMatchObject({
      method_of_preparation: [
        seededPreparation(createPreparationDataSet(), PREPARATIONS.v60).config
          .uuid,
      ],
      method_of_preparation_tools: [toolUuid(1)],
    });
});
