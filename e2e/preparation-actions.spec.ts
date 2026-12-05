import { expect, test } from './fixtures';
import { dialogsClosed, NO_BEAN_FILTER, showTab } from './support/beans';
import { chooseInBrewSelect, openAddBrew } from './support/brew-form';
import { localDateTime } from './support/local-time';
import {
  createPreparationDataSet,
  preparationAction,
  preparationCard,
  preparationMenuEntries,
  preparationNames,
  PREPARATIONS,
  preparationSegment,
  seededPreparation,
  startWithPreparations,
  storedPreparation,
  storedPreparations,
  TOOLS,
} from './support/preparations';
import { readStoredValue } from './support/stored-values';
import { toast } from './support/toast';

/**
 * Characterization of the menu of a preparation card as it works today: archiving, copying,
 * deleting a method without brews, its brews and its custom parameters. Deleting a method with
 * brews is in delete-with-brews.spec.ts, its tools in preparation-tools.spec.ts.
 */

test('the menu offers archiving only for a current method and the device only for espresso', async ({
  page,
}) => {
  await startWithPreparations(page);

  expect(await preparationMenuEntries(page, PREPARATIONS.v60)).toEqual([
    'Details',
    'Customize parameters',
    'Repeat',
    'Edit',
    'Show brews',
    'Archive',
    'Delete',
  ]);
  expect(await preparationMenuEntries(page, PREPARATIONS.espresso)).toEqual([
    'Details',
    'Customize parameters',
    'Repeat',
    'Edit',
    'Show brews',
    'Archive',
    'Device connection',
    'Delete',
  ]);
  await showTab(preparationSegment(page, 'Archive'));
  expect(await preparationMenuEntries(page, PREPARATIONS.archived)).toEqual([
    'Details',
    'Customize parameters',
    'Repeat',
    'Edit',
    'Show brews',
    'Delete',
  ]);
});

test('archiving a method moves it to the archive and resets the brew and bean filters', async ({
  page,
}) => {
  const data = createPreparationDataSet();
  const v60 = seededPreparation(data, PREPARATIONS.v60);
  const [settings] = data.SETTINGS;
  const filtered = {
    mill: [],
    bean: [],
    method_of_preparation: [v60.config.uuid],
    method_of_preparation_tools: [v60.tools[0].config.uuid],
    water: [],
    favourite: true,
    best_brew: false,
    chart_data: false,
    profiles: [],
    rating: { upper: 5, lower: -1 },
  };
  const favourites = { ...NO_BEAN_FILTER, favourite: true };
  await startWithPreparations(page, {
    ...data,
    SETTINGS: [
      {
        ...settings,
        brew_filter: { OPEN: filtered, ARCHIVED: filtered },
        bean_filter: {
          OPEN: favourites,
          ARCHIVED: favourites,
          FROZEN: favourites,
        },
      },
    ],
  });

  await preparationAction(page, PREPARATIONS.v60, 'Archive');

  await expect(
    toast(page, 'Preparation method has been archived'),
  ).toBeVisible();
  await dialogsClosed(page);
  expect(await preparationNames(page)).toEqual([
    PREPARATIONS.espresso,
    PREPARATIONS.jebena,
  ]);
  const stored = await storedPreparation(page, PREPARATIONS.v60);
  expect(stored).toMatchObject({
    ...v60,
    finished: true,
    config: {
      ...v60.config,
      rev: 1,
      updated_at: expect.any(Number),
      updated_by: expect.any(String),
    },
  });
  await expect
    .poll(async () => {
      const [after] =
        (await readStoredValue<
          {
            brew_filter: Record<
              string,
              {
                method_of_preparation: string[];
                method_of_preparation_tools: string[];
                favourite: boolean;
              }
            >;
            bean_filter: Record<string, { favourite: boolean }>;
          }[]
        >(page, 'SETTINGS')) ?? [];
      return [
        after.brew_filter.OPEN.method_of_preparation,
        after.brew_filter.OPEN.method_of_preparation_tools,
        after.brew_filter.ARCHIVED.method_of_preparation,
        after.brew_filter.OPEN.favourite,
        after.bean_filter.OPEN.favourite,
      ];
    })
    .toEqual([[], [], [], false, false]);

  await showTab(preparationSegment(page, 'Archive'));
  // As stored: the V60 was stored first.
  expect(await preparationNames(page)).toEqual([
    PREPARATIONS.v60,
    PREPARATIONS.archived,
  ]);
});

test('"Repeat" adds a copy with new ids for the method and its tools', async ({
  page,
}) => {
  const data = createPreparationDataSet();
  await startWithPreparations(page, data);
  const v60 = seededPreparation(data, PREPARATIONS.v60);

  await preparationAction(page, PREPARATIONS.v60, 'Repeat');

  await expect(
    toast(page, 'Preparation method copied successfully'),
  ).toBeVisible();
  await dialogsClosed(page);
  expect(await preparationNames(page)).toEqual([
    PREPARATIONS.v60,
    PREPARATIONS.espresso,
    PREPARATIONS.jebena,
    'Copy V60',
  ]);
  const stored = await storedPreparations(page);
  expect(stored.slice(0, -1)).toEqual(data.PREPARATION);
  const copy = stored.at(-1)!;
  expect(copy).toMatchObject({
    name: 'Copy V60',
    type: 'V60',
    style_type: 'POUR OVER',
    finished: false,
    attachments: [],
    config: { rev: 1 },
  });
  expect(copy.config.uuid).not.toBe(v60.config.uuid);
  // The archived tool comes along, archived.
  expect(copy.tools.map((tool) => [tool.name, tool.archived] as const)).toEqual(
    [
      [TOOLS.paper, false],
      [TOOLS.metal, false],
      [TOOLS.cloth, true],
    ],
  );
  for (const [i, tool] of copy.tools.entries()) {
    expect(tool.config.uuid).not.toBe(v60.tools[i].config.uuid);
  }
  // The copy has no brews.
  await expect(
    preparationCard(page, 'Copy V60').locator('ion-text').first(),
  ).toHaveText('0');
});

test('a method without brews is deleted after a question', async ({ page }) => {
  const data = createPreparationDataSet();
  await startWithPreparations(page, data);
  const jebena = seededPreparation(data, PREPARATIONS.jebena);

  await preparationAction(page, PREPARATIONS.jebena, 'Delete');
  const question = page.getByRole('alertdialog');
  await expect(question).toHaveAccessibleName(
    'Are you sure? Delete preparation method? No brews will be deleted.',
  );
  await question.getByRole('button', { name: 'Yes' }).click();

  await expect(
    toast(page, 'Preparation method has been deleted'),
  ).toBeVisible();
  await dialogsClosed(page);
  expect(await preparationNames(page)).toEqual([
    PREPARATIONS.v60,
    PREPARATIONS.espresso,
  ]);
  expect(await storedPreparations(page)).toEqual(
    data.PREPARATION.filter((entry) => entry !== jebena),
  );
  expect(((await readStoredValue<unknown[]>(page, 'BREWS')) ?? []).length).toBe(
    data.BREWS.length,
  );
  await expect
    .poll(() => readStoredValue(page, 'DELETION_JOURNAL'))
    .toEqual([
      expect.objectContaining({
        collection: 'PREPARATION',
        uuid: jebena.config.uuid,
      }),
    ]);
});

test('"Show brews" lists the brews of the method, newest first', async ({
  page,
}) => {
  await startWithPreparations(page);

  await preparationAction(page, PREPARATIONS.v60, 'Show brews');

  await expect(page.getByRole('dialog', { name: 'Brews' })).toBeVisible();
  // The page behind the dialog is hidden, so these are the brews of the dialog.
  const dates = page.getByRole('listitem').getByRole('heading', { level: 2 });
  await expect(dates).toHaveCount(5);
  for (const [i, date] of [
    localDateTime('2026-02-26T09:00:00+01:00'),
    localDateTime('2026-02-25T09:00:00+01:00'),
    localDateTime('2026-02-24T09:00:00+01:00'),
    localDateTime('2026-02-23T09:00:00+01:00'),
    localDateTime('2026-01-15T09:00:00+01:00'),
  ].entries()) {
    await expect(dates.nth(i)).toHaveAccessibleName(date);
  }
});

test('custom parameters are stored at once and shape the brew form of the method', async ({
  page,
}) => {
  const data = createPreparationDataSet();
  await startWithPreparations(page, data);

  await preparationAction(page, PREPARATIONS.espresso, 'Customize parameters');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Customize parameters' }),
  ).toBeVisible();
  const enable = page.getByRole('checkbox', { name: 'Use custom parameters' });
  await expect(enable).not.toBeChecked();
  // The tabs come with the checkbox.
  await expect(
    page.locator('app-preparation-custom-parameters').getByRole('tab'),
  ).toHaveCount(0);
  await enable.click();
  await expect
    .poll(
      async () =>
        (await storedPreparation(page, PREPARATIONS.espresso))
          ?.use_custom_parameters,
    )
    .toBe(true);
  const tabs = page
    .locator('app-preparation-custom-parameters')
    .getByRole('tab');
  await expect(tabs).toHaveCount(5);
  for (const [i, name] of [
    'Manage',
    'Default',
    'Sort',
    'List view parameters',
    'Repeat',
  ].entries()) {
    await expect(tabs.nth(i)).toHaveAccessibleName(name);
  }
  await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
  await page
    .getByRole('checkbox', { name: 'Grind Setting', exact: true })
    .click();
  await expect
    .poll(async () => {
      const stored = (await storedPreparation(
        page,
        PREPARATIONS.espresso,
      )) as unknown as { manage_parameters?: Record<string, boolean> };
      return stored?.manage_parameters?.grind_size;
    })
    .toBe(false);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await dialogsClosed(page);
  await expect(
    preparationCard(page, PREPARATIONS.espresso).getByText(
      'Parameters customized',
    ),
  ).toBeVisible();

  // The brew form shows the parameters of the method chosen.
  await page.goto('/');
  await openAddBrew(page);
  await expect(
    page.getByRole('textbox', { name: 'Grind Setting' }),
  ).toBeVisible();
  await chooseInBrewSelect(page, 'Preparation method', PREPARATIONS.espresso);
  await expect(
    page.getByRole('textbox', { name: 'Grind Setting' }),
  ).toHaveCount(0);
});

test('a machine is connected in a wizard and stored only at Done', async ({
  page,
}) => {
  // The machine answers its status, as a Gaggiuino in the same Wi-Fi does.
  await page.route('http://192.168.1.20/**', (route) =>
    route.fulfill({ status: 200, json: {} }),
  );
  await startWithPreparations(page);
  const [before] =
    (await readStoredValue<Record<string, unknown>[]>(page, 'SETTINGS')) ?? [];

  await preparationAction(page, PREPARATIONS.espresso, 'Device connection');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Connect machine' }),
  ).toBeVisible();
  await page.getByRole('radio', { name: /^Gaggiuino/ }).check();
  await page
    .getByRole('textbox', { name: 'Address of the machine' })
    .fill(' 192.168.1.20/ ');
  await page.getByRole('button', { name: 'Check', exact: true }).click();
  await expect(page.getByText('Gaggiuino connected')).toBeVisible();
  // Nothing is stored before Done.
  expect(
    (
      (await storedPreparation(page, PREPARATIONS.espresso)) as unknown as {
        connectedPreparationDevice?: { type: string };
      }
    )?.connectedPreparationDevice?.type ?? 'NONE',
  ).toBe('NONE');

  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await dialogsClosed(page);
  await expect
    .poll(
      async () =>
        (
          (await storedPreparation(page, PREPARATIONS.espresso)) as unknown as {
            connectedPreparationDevice?: object;
          }
        )?.connectedPreparationDevice,
    )
    .toMatchObject({ type: 'GAGGIUINO', url: 'http://192.168.1.20' });
  // A machine that only imports turns on nothing for the scale.
  const [settings] =
    (await readStoredValue<Record<string, unknown>[]>(page, 'SETTINGS')) ?? [];
  expect(settings.wake_lock).toBe(before.wake_lock);

  // Connected, the same action opens its page; forgetting keeps the method.
  await preparationAction(page, PREPARATIONS.espresso, 'Device connection');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Gaggiuino' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
  await page.getByRole('button', { name: 'Forget', exact: true }).click();
  await dialogsClosed(page);
  await expect
    .poll(
      async () =>
        (
          (await storedPreparation(page, PREPARATIONS.espresso)) as unknown as {
            connectedPreparationDevice?: object;
          }
        )?.connectedPreparationDevice,
    )
    .toMatchObject({ type: 'NONE', url: '' });
  expect(await storedPreparation(page, PREPARATIONS.espresso)).toMatchObject({
    name: PREPARATIONS.espresso,
    type: 'PORTAFILTER',
  });
});
