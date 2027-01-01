import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { dialogsClosed } from './support/beans';
import {
  backToBrews,
  brewAction,
  chooseInBrewSelect,
  openAddBrew,
  openFieldsTemplate,
  saveBrew,
  setInForm,
  showBrewsTab,
} from './support/brew-form';
import {
  brewFilterSheet,
  brewPropertyRow,
  brewPropertySheet,
  openBrewProperty,
} from './support/brew-list';
import { startWithFirstBrew } from './support/first-brew';
import {
  addToolInForm,
  createPreparationDataSet,
  createPreparationDataSetWithTools,
  dialogTitled,
  openEditForm,
  pageTools,
  preparationAction,
  preparationForm,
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
import { toast, toastButton } from './support/toast';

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

/** Opens the form of the first method on the preparation methods page. */
async function editPreparationMethod(page: Page): Promise<void> {
  await preparationAction(page, PREPARATIONS.v60, 'Edit');
  await expect(preparationForm(page)).toBeVisible();
}

/**
 * Picks a tool in the brew form. Like the other choosers of the brew form, a
 * tap during the form's animation can get lost, so it is repeated until the
 * chooser shows up.
 */
async function chooseTool(page: Page, tool: string): Promise<void> {
  const select = page.getByRole('button', { name: /^Accessories, / });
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
    page.getByRole('button', { name: `Accessories, ${tool}` }),
  ).toBeVisible();
}

const toolsPage = (page: Page) => dialogTitled(page, 'Accessories');
const toolSheet = (page: Page) => page.locator('app-preparation-edit-tool');

/** Opens the page of accessories from the form of a method. */
async function openToolsPage(page: Page, name: string): Promise<void> {
  await openEditForm(page, name);
  await page.getByRole('button', { name: 'Manage accessories' }).click();
  await expect(toolsPage(page)).toBeVisible();
}

async function openToolSheet(page: Page, tool: string): Promise<void> {
  await toolsPage(page).getByText(tool, { exact: true }).click();
  // A trial click waits until the sheet has finished sliding in.
  await toolSheet(page)
    .getByRole('button', { name: 'Save' })
    .click({ trial: true });
}

/** Picks `action` in the menu of "More" of an accessory's row. */
async function toolAction(
  page: Page,
  tool: string,
  action: string,
): Promise<void> {
  await toolsPage(page)
    .getByRole('button', { name: `More actions for ${tool}` })
    .click();
  await page.getByRole('menuitem', { name: action, exact: true }).click();
}

/** The names of the accessories on the page, the archived ones after opening their row. */
async function toolNames(page: Page): Promise<string[]> {
  return (await pageTools(page)).map((row) => row.replace(/, \d+ brews?$/, ''));
}

test('deleting an accessory removes it from the brews that used it', async ({
  page,
}) => {
  await startWithFirstBrew(page);
  await openFieldsTemplate(page);
  await setInForm(page, 'Accessories', true);
  await backToBrews(page);

  await page.getByRole('tab', { name: 'Profile' }).click();
  await page.getByRole('button', { name: /^Preparations/ }).click();
  await editPreparationMethod(page);
  await addToolInForm(page, 'Scale');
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
  await page.getByRole('button', { name: 'Manage accessories' }).click();
  await toolAction(page, 'Scale', 'Delete');
  // The sheet offers archiving first; deleting takes the tool out of the brew.
  // The dialog role sits inside the modal's shadow root, around a slot, so
  // its buttons are found from the modal that carries the title.
  const sheet = dialogTitled(page, 'Delete Scale?');
  await expect(
    sheet.getByRole('button', { name: 'Archive instead' }),
  ).toBeVisible();
  await sheet.getByRole('button', { name: 'Remove from 1 brew' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(toolsPage(page).getByText('Scale', { exact: true })).toHaveCount(
    0,
  );
  // Nothing is changed while Undo is offered.
  const [whileUndo] =
    (await readStoredValue<StoredBrew[]>(page, 'BREWS')) ?? [];
  expect(whileUndo.method_of_preparation_tools).toEqual([tool.config.uuid]);
  await expect(toast(page, '“Scale” deleted')).toBeVisible();
  await toolsPage(page)
    .getByRole('button', { name: 'Back to Edit preparation' })
    .click();
  await page.getByRole('button', { name: 'Close editing' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await expect
    .poll(
      async () => {
        const [stored] =
          (await readStoredValue<StoredBrew[]>(page, 'BREWS')) ?? [];
        return stored?.method_of_preparation_tools;
      },
      { timeout: 20_000 },
    )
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

/** The tools page is itself a modal, so only the question has to close, not every dialog. */
async function answerQuestionOnPage(
  page: Page,
  name: string,
  answer: 'Yes' | 'No',
): Promise<void> {
  const question = page
    .getByRole('alertdialog')
    .filter({ hasText: `Delete “${name}”?` });
  await question.getByRole('button', { name: answer }).click();
  await expect(question).toHaveCount(0);
}

test('an accessory without brews is deleted only after the question, with Undo', async ({
  page,
}) => {
  const base = createPreparationDataSet();
  // In the data set the archived cloth filter is used in one brew.
  const data = {
    ...base,
    BREWS: base.BREWS.map((brew) => ({
      ...brew,
      method_of_preparation_tools: brew.method_of_preparation_tools.filter(
        (uuid) => uuid !== toolUuid(3),
      ),
    })),
  };
  await startWithPreparations(page, data);
  const seeded = seededPreparation(data, PREPARATIONS.v60);

  await openToolsPage(page, PREPARATIONS.v60);
  await toolsPage(page)
    .getByRole('button', { name: 'Archive, 1 accessory' })
    .click();
  await toolAction(page, TOOLS.cloth, 'Delete');
  await answerQuestionOnPage(page, TOOLS.cloth, 'No');
  await expect.poll(() => toolNames(page)).toContain(TOOLS.cloth);

  await toolAction(page, TOOLS.cloth, 'Delete');
  await answerQuestionOnPage(page, TOOLS.cloth, 'Yes');
  const deleted = `“${TOOLS.cloth}” deleted`;
  await expect(toast(page, deleted)).toBeVisible();
  expect(await toolNames(page)).not.toContain(TOOLS.cloth);
  // Nothing is deleted while Undo is offered.
  expect(await storedPreparation(page, PREPARATIONS.v60)).toEqual(seeded);

  await toastButton(page, deleted, 'Undo').click();
  await expect.poll(() => toolNames(page)).toContain(TOOLS.cloth);
  expect(await storedPreparation(page, PREPARATIONS.v60)).toEqual(seeded);
});

test('the page lists the current accessories with their brews, the archived ones behind a row', async ({
  page,
}) => {
  await startWithPreparations(page);

  await openToolsPage(page, PREPARATIONS.v60);
  await expect.poll(() => toolNames(page)).toEqual([TOOLS.paper, TOOLS.metal]);
  expect(await pageTools(page)).toContain(`${TOOLS.paper}, 2 brews`);
  await toolsPage(page)
    .getByRole('button', { name: 'Archive, 1 accessory' })
    .click();
  await expect
    .poll(() => toolNames(page))
    .toEqual([TOOLS.paper, TOOLS.metal, TOOLS.cloth]);
});

test('an accessory sheet stores the accessory at once, the form keeps its own changes', async ({
  page,
}) => {
  const data = createPreparationDataSet();
  await startWithPreparations(page, data);
  const v60 = seededPreparation(data, PREPARATIONS.v60);

  await openEditForm(page, PREPARATIONS.v60);
  await preparationForm(page)
    .getByRole('textbox', { name: 'Name' })
    .fill('V60 changed');
  await page.getByRole('button', { name: 'Manage accessories' }).click();
  await openToolSheet(page, TOOLS.paper);
  const name = toolSheet(page).getByRole('textbox', {
    name: 'Name',
    disabled: false,
  });
  await expect(name).toHaveValue(TOOLS.paper);
  await name.fill('Paper filter 02');
  await toolSheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(toast(page, 'Accessory changed')).toBeVisible();
  await expect(toolSheet(page)).toHaveCount(0);
  await expect
    .poll(() => toolNames(page))
    .toEqual(['Paper filter 02', TOOLS.metal]);
  await toolsPage(page)
    .getByRole('button', { name: 'Back to Edit preparation' })
    .click();

  await expect
    .poll(() => toolChips(page))
    .toEqual(['Paper filter 02 ✓', `${TOOLS.metal} ✓`, TOOLS.cloth]);
  await expect(
    preparationForm(page).getByRole('textbox', { name: 'Name' }),
  ).toHaveValue('V60 changed');
  const stored = await storedPreparation(page, PREPARATIONS.v60);
  expect(stored?.tools[0].config.uuid).toBe(v60.tools[0].config.uuid);
  expect(stored?.name).toBe(PREPARATIONS.v60);
});

test('an accessory added in the form shows on the page of accessories, stored once', async ({
  page,
}) => {
  await startWithPreparations(page);

  await openEditForm(page, PREPARATIONS.v60);
  await preparationForm(page)
    .getByRole('textbox', { name: 'Name' })
    .fill('V60 changed');
  await addToolInForm(page, 'Scale');
  await page.getByRole('button', { name: 'Manage accessories' }).click();

  await expect
    .poll(() => toolNames(page))
    .toEqual([TOOLS.paper, TOOLS.metal, 'Scale']);
  await toolsPage(page)
    .getByRole('button', { name: 'Back to Edit preparation' })
    .click();
  await expect
    .poll(() => toolChips(page))
    .toEqual([`${TOOLS.paper} ✓`, `${TOOLS.metal} ✓`, TOOLS.cloth, 'Scale ✓']);
  // Only the accessory was stored, not the rest of the form.
  const stored = await storedPreparation(page, PREPARATIONS.v60);
  expect(stored?.name).toBe(PREPARATIONS.v60);

  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect
    .poll(async () =>
      (await storedPreparation(page, 'V60 changed'))?.tools.map(
        (tool) => tool.name,
      ),
    )
    .toEqual([TOOLS.paper, TOOLS.metal, TOOLS.cloth, 'Scale']);
});

test('an accessory taken off or chosen again in the form shows so on the page of accessories', async ({
  page,
}) => {
  await startWithPreparations(page);

  await openEditForm(page, PREPARATIONS.v60);
  await preparationForm(page)
    .getByRole('button', { name: TOOLS.metal, exact: true })
    .click();
  await preparationForm(page)
    .getByRole('button', { name: TOOLS.cloth, exact: true })
    .click();
  await page.getByRole('button', { name: 'Manage accessories' }).click();

  await expect.poll(() => toolNames(page)).toEqual([TOOLS.paper, TOOLS.cloth]);
  await toolsPage(page)
    .getByRole('button', { name: 'Back to Edit preparation' })
    .click();
  await expect
    .poll(() => toolChips(page))
    .toEqual([`${TOOLS.paper} ✓`, TOOLS.metal, `${TOOLS.cloth} ✓`]);
  // Stored before the page opened, so closing neither asks nor undoes it.
  await page.getByRole('button', { name: 'Close editing' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const stored = await storedPreparation(page, PREPARATIONS.v60);
  expect(stored?.tools.map((tool) => [tool.name, tool.archived])).toEqual([
    [TOOLS.paper, false],
    [TOOLS.metal, true],
    [TOOLS.cloth, false],
  ]);
});

test('an accessory without a name is not stored', async ({ page }) => {
  const data = createPreparationDataSet();
  await startWithPreparations(page, data);

  await openToolsPage(page, PREPARATIONS.v60);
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

test('an accessory added on the page is stored at once, with a name', async ({
  page,
}) => {
  await startWithPreparations(page);

  await openToolsPage(page, PREPARATIONS.v60);
  await toolsPage(page).getByText('Add accessory').click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'New accessory' }),
  ).toBeVisible();
  const name = toolSheet(page).getByRole('textbox', {
    name: 'Name',
    disabled: false,
  });
  await expect(name).toBeFocused();
  await toolSheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(name).toHaveAttribute('aria-invalid', 'true');

  await name.fill('Sieve');
  await toolSheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(toolSheet(page)).toHaveCount(0);
  await expect
    .poll(() => toolNames(page))
    .toEqual([TOOLS.paper, TOOLS.metal, 'Sieve']);
  const stored = await storedPreparation(page, PREPARATIONS.v60);
  expect(stored?.tools.map((tool) => tool.name)).toEqual([
    TOOLS.paper,
    TOOLS.metal,
    TOOLS.cloth,
    'Sieve',
  ]);
});

test('archiving and restoring an accessory is stored at once', async ({
  page,
}) => {
  await startWithPreparations(page);

  await openToolsPage(page, PREPARATIONS.v60);
  await toolAction(page, TOOLS.metal, 'Archive');
  await expect.poll(() => toolNames(page)).toEqual([TOOLS.paper]);
  const archived = await storedPreparation(page, PREPARATIONS.v60);
  expect(archived?.tools.map((tool) => [tool.name, tool.archived])).toEqual([
    [TOOLS.paper, false],
    [TOOLS.metal, true],
    [TOOLS.cloth, true],
  ]);

  await toolsPage(page)
    .getByRole('button', { name: 'Archive, 2 accessories' })
    .click();
  await toolAction(page, TOOLS.cloth, 'Restore');
  await expect
    .poll(async () =>
      (await storedPreparation(page, PREPARATIONS.v60))?.tools.map((tool) => [
        tool.name,
        tool.archived,
      ]),
    )
    .toEqual([
      [TOOLS.paper, false],
      [TOOLS.metal, true],
      [TOOLS.cloth, false],
    ]);

  await expect(toast(page, `“${TOOLS.cloth}” restored`)).toBeVisible();
});

test('the order of the accessories is stored when its dialog closes', async ({
  page,
}) => {
  await startWithPreparations(page);
  const sortedNames = async () =>
    (
      await page
        .locator('app-preparation-sort-tools')
        .getByRole('listitem')
        .allInnerTexts()
    ).map((row) => row.replace(/\s+/g, ' ').trim());

  await openToolsPage(page, PREPARATIONS.v60);
  await toolsPage(page).getByRole('button', { name: 'Order' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Sort accessories' }),
  ).toBeVisible();
  expect(await sortedNames()).toEqual([
    TOOLS.paper,
    TOOLS.metal,
    `${TOOLS.cloth} Archived`,
  ]);
  await page.getByRole('button', { name: `Move ${TOOLS.cloth} up` }).click();
  await page.getByRole('button', { name: `Move ${TOOLS.cloth} up` }).click();
  await expect
    .poll(sortedNames)
    .toEqual([`${TOOLS.cloth} Archived`, TOOLS.paper, TOOLS.metal]);
  await page.getByRole('button', { name: 'Back', exact: true }).last().click();

  await expect
    .poll(async () =>
      (await storedPreparation(page, PREPARATIONS.v60))?.tools.map(
        (tool) => tool.name,
      ),
    )
    .toEqual([TOOLS.cloth, TOOLS.paper, TOOLS.metal]);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Sort accessories' }),
  ).toHaveCount(0);
});

test('the brew form offers the tools of the chosen method, the archived ones folded below', async ({
  page,
}) => {
  const data = createPreparationDataSetWithTools();
  await startAppWith(page, data);
  await openAddBrew(page);
  // Its own parameters leave the tools out.
  await chooseInBrewSelect(page, 'Preparation', PREPARATIONS.jebena);
  await expect(
    page.getByRole('button', { name: /^Preparation, / }),
  ).toHaveAccessibleName(`Preparation, ${PREPARATIONS.jebena}`);
  await expect(
    page.getByRole('button', { name: /^Accessories, / }),
  ).toHaveCount(0);

  await chooseInBrewSelect(page, 'Preparation', PREPARATIONS.v60);
  const select = page.getByRole('button', { name: /^Accessories, / });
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
    page.getByRole('dialog', { name: 'Please choose your accessories' }),
  ).toBeVisible();
  await expect(chooser.getByRole('checkbox')).toHaveCount(2);
  await expect(chooser.locator('.choice-label')).toHaveText([
    TOOLS.paper,
    TOOLS.metal,
  ]);
  // The search narrows the tools.
  await chooser
    .getByRole('searchbox', { name: 'Search accessories' })
    .fill('metal');
  await expect(chooser.locator('.choice-label')).toHaveText([TOOLS.metal]);
  await chooser.getByRole('searchbox', { name: 'Search accessories' }).fill('');
  await expect(chooser.locator('.choice-label')).toHaveText([
    TOOLS.paper,
    TOOLS.metal,
  ]);
  await chooser.getByRole('checkbox', { name: TOOLS.metal }).click();

  await chooser.getByRole('button', { name: 'Archive, 1 accessory' }).click();
  await expect(chooser.locator('.choice-label')).toHaveText([
    TOOLS.paper,
    TOOLS.metal,
    TOOLS.cloth,
  ]);
  await chooser.getByRole('checkbox', { name: TOOLS.cloth }).click();
  await chooser.getByRole('button', { name: 'Choose', exact: true }).click();
  await expect(chooser).toHaveCount(0);
  // In the order of the tools, not of the taps.
  await expect(
    page.getByRole('button', { name: /^Accessories, / }),
  ).toHaveAccessibleName(`Accessories, ${TOOLS.metal}, ${TOOLS.cloth}`);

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

test('the brew filter chooses tools, which bring their method', async ({
  page,
}) => {
  await startAppWith(page);
  await page.getByRole('tab', { name: /^Brews/ }).click();
  await openBrewProperty(page, 'Accessories');
  const chooser = brewPropertySheet(page, 'Accessories');
  await chooser
    .getByRole('checkbox', { name: `${TOOLS.paper} · ${PREPARATIONS.v60}` })
    .click();
  await chooser.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(chooser).toHaveCount(0);
  // The row is the native button of an Ionic item: its name holds the words.
  await expect(brewPropertyRow(page, 'Accessories')).toHaveAccessibleName(
    new RegExp(`^Accessories, .*${TOOLS.paper}`),
  );

  await brewFilterSheet(page)
    .getByRole('button', { name: /^Show / })
    .click();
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
