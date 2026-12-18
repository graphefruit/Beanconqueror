import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import {
  answerDeleteQuestion,
  dialogsClosed,
  NO_BEAN_FILTER,
} from './support/beans';
import { associatedBrewDays, dayHeadName } from './support/brew-list';
import {
  createPreparationDataSet,
  formName,
  openPreparationDetailRow,
  preparationAction,
  preparationCardHead,
  preparationMenuEntries,
  preparationNames,
  PREPARATIONS,
  seededPreparation,
  showPreparationArchive,
  startWithPreparations,
  storedPreparation,
  storedPreparations,
  TOOLS,
} from './support/preparations';
import { readStoredValue } from './support/stored-values';
import { toast } from './support/toast';
import { tallScreen } from './support/virtual-list';

/**
 * The sheet "More actions" of a preparation card (V5 T2): the same for "…" and a long press, in
 * groups of details and editing, brewing and archiving; archiving and deleting with Undo,
 * duplicating, the brews. Its tools are in preparation-tools.spec.ts.
 */

/** A button of the toast showing `message`; an earlier toast may still be there. */
function toastButton(page: Page, message: string, name: 'Undo' | 'Close') {
  return page
    .locator('ion-toast')
    .filter({ hasText: message })
    .getByRole('button', { name, exact: true });
}

test('the sheet groups details and editing, the actions of the method and archiving, Restore for an archived method', async ({
  page,
}) => {
  await startWithPreparations(page);

  expect(await preparationMenuEntries(page, PREPARATIONS.v60)).toEqual([
    'Details',
    'Edit',
    'Show brews, 5',
    'Brew',
    'Duplicate',
    'Fields',
    'Archive',
    'Delete',
  ]);
  // Without brews there is nothing to show. A method of its own may connect
  // a machine whatever its style, as in the former menu.
  expect(await preparationMenuEntries(page, PREPARATIONS.jebena)).toEqual([
    'Details',
    'Edit',
    'Brew',
    'Duplicate',
    'Fields',
    'Connect machine',
    'Archive',
    'Delete',
  ]);
  // An espresso method can have a machine, connected as from its detail.
  expect(await preparationMenuEntries(page, PREPARATIONS.espresso)).toContain(
    'Connect machine',
  );
  await showPreparationArchive(page);
  expect(await preparationMenuEntries(page, PREPARATIONS.archived)).toEqual([
    'Details',
    'Edit',
    'Show brews, 1',
    'Duplicate',
    'Fields',
    'Restore',
    'Delete',
  ]);
});

test('archiving a method offers Undo and resets the brew and bean filters', async ({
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

  await expect(toast(page, `“${PREPARATIONS.v60}” archived`)).toBeVisible();
  await expect
    .poll(() => preparationNames(page))
    .toEqual([PREPARATIONS.espresso, PREPARATIONS.jebena]);
  expect(await storedPreparation(page, PREPARATIONS.v60)).toMatchObject({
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

  await toastButton(page, `“${PREPARATIONS.v60}” archived`, 'Undo').click();
  await expect
    .poll(
      async () => (await storedPreparation(page, PREPARATIONS.v60))?.finished,
    )
    .toBe(false);
  await expect.poll(() => preparationNames(page)).toContain(PREPARATIONS.v60);
});

test('"Duplicate" opens a copy without machine and photos, which "Save" adds with new ids for its tools', async ({
  page,
}) => {
  const data = createPreparationDataSet();
  await startWithPreparations(page, data);
  const v60 = seededPreparation(data, PREPARATIONS.v60);

  await preparationAction(page, PREPARATIONS.v60, 'Duplicate');
  await expect(formName(page)).toHaveValue('Copy of V60');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(toast(page, 'Preparation copied successfully')).toBeVisible();
  await dialogsClosed(page);
  // Unused, so after the used ones, by name.
  await expect
    .poll(() => preparationNames(page))
    .toEqual([
      PREPARATIONS.espresso,
      PREPARATIONS.v60,
      PREPARATIONS.jebena,
      'Copy of V60',
    ]);
  const stored = await storedPreparations(page);
  expect(stored.slice(0, -1)).toEqual(data.PREPARATION);
  const copy = stored.at(-1)!;
  expect(copy).toMatchObject({
    name: 'Copy of V60',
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
  await expect(preparationCardHead(page, 'Copy of V60')).toHaveAccessibleName(
    /^Copy of V60 ?, Pourover$/,
  );
});

test('a method without brews is deleted after the plain question once Undo is gone', async ({
  page,
}) => {
  const data = createPreparationDataSet();
  await startWithPreparations(page, data);
  const jebena = seededPreparation(data, PREPARATIONS.jebena);

  await preparationAction(page, PREPARATIONS.jebena, 'Delete');
  await answerDeleteQuestion(page, PREPARATIONS.jebena, 'No');
  await expect
    .poll(() => preparationNames(page))
    .toContain(PREPARATIONS.jebena);

  await preparationAction(page, PREPARATIONS.jebena, 'Delete');
  await answerDeleteQuestion(page, PREPARATIONS.jebena, 'Yes');
  await expect(toast(page, `“${PREPARATIONS.jebena}” deleted`)).toBeVisible();
  await expect
    .poll(() => preparationNames(page))
    .toEqual([PREPARATIONS.espresso, PREPARATIONS.v60]);
  // Nothing is deleted while Undo is offered.
  expect(await storedPreparations(page)).toEqual(data.PREPARATION);

  await toastButton(page, `“${PREPARATIONS.jebena}” deleted`, 'Close').click();

  await expect
    .poll(() => storedPreparations(page))
    .toEqual(data.PREPARATION.filter((entry) => entry !== jebena));
  expect((await readStoredValue<unknown[]>(page, 'BREWS')) ?? []).toHaveLength(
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

test('Undo keeps a method that was to be deleted', async ({ page }) => {
  const data = createPreparationDataSet();
  await startWithPreparations(page, data);

  await preparationAction(page, PREPARATIONS.jebena, 'Delete');
  await answerDeleteQuestion(page, PREPARATIONS.jebena, 'Yes');
  await toastButton(page, `“${PREPARATIONS.jebena}” deleted`, 'Undo').click();

  await expect
    .poll(() => preparationNames(page))
    .toContain(PREPARATIONS.jebena);
  expect(await storedPreparations(page)).toEqual(data.PREPARATION);
});

test('a method with brews is archived instead, or deleted with its brews', async ({
  page,
}) => {
  const data = createPreparationDataSet();
  await startWithPreparations(page, data);

  await preparationAction(page, PREPARATIONS.v60, 'Delete');
  // Ionic slots the sheet into its dialog; the page behind it is hidden.
  await expect(
    page.getByRole('dialog', { name: 'Used in 5 brews' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Archive instead' }).click();
  await expect(toast(page, `“${PREPARATIONS.v60}” archived`)).toBeVisible();
  await expect
    .poll(
      async () => (await storedPreparation(page, PREPARATIONS.v60))?.finished,
    )
    .toBe(true);

  await showPreparationArchive(page);
  await preparationAction(page, PREPARATIONS.v60, 'Delete');
  await page
    .getByRole('button', { name: 'Delete preparation and 5 brews' })
    .click();
  await expect(toast(page, `“${PREPARATIONS.v60}” deleted`)).toBeVisible();
  await toastButton(page, `“${PREPARATIONS.v60}” deleted`, 'Close').click();
  await expect
    .poll(async () => (await storedPreparations(page)).length)
    .toBe(data.PREPARATION.length - 1);
  await expect
    .poll(
      async () =>
        ((await readStoredValue<unknown[]>(page, 'BREWS')) ?? []).length,
    )
    .toBe(data.BREWS.length - 5);
});

test('"Show brews" lists the brews of the method, newest first', async ({
  page,
}) => {
  await startWithPreparations(page);
  // All its brews at once: a list renders only those near the screen.
  await tallScreen(page);

  // The hidden comma before the count starts a word of its own.
  await preparationAction(page, PREPARATIONS.v60, /^Show brews ?, 5$/);

  await expect(page.getByRole('dialog', { name: 'Brews' })).toBeVisible();
  // Each brew was made on a day of its own: one head of the day per card.
  const dates = associatedBrewDays(page);
  await expect(dates).toHaveCount(5);
  for (const [i, date] of [
    '2026-02-26T09:00:00+01:00',
    '2026-02-25T09:00:00+01:00',
    '2026-02-24T09:00:00+01:00',
    '2026-02-23T09:00:00+01:00',
    '2026-01-15T09:00:00+01:00',
  ].entries()) {
    await expect(dates.nth(i)).toHaveAccessibleName(dayHeadName(date));
  }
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

  // An espresso method without a machine offers it in its detail.
  await openPreparationDetailRow(
    page,
    PREPARATIONS.espresso,
    /^Connect machine/,
  );
  await expect(
    page.getByRole('heading', { level: 1, name: 'Connect machine' }),
  ).toBeVisible();
  // The machines are buttons in a list: keys only move the focus over them,
  // a press goes on to the connection.
  const machines = page.getByRole('list', { name: 'Machine' });
  const gaggiuino = machines.getByRole('button', {
    name: /^Gaggiuino.*, next step$/,
  });
  await gaggiuino.focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Tab');
  await expect(page.getByText('1 of 3')).toBeVisible();
  await gaggiuino.focus();
  await page.keyboard.press('Enter');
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
  // Done leads on to the page of the machine, where its settings are.
  await expect(
    page.getByRole('heading', { level: 1, name: 'Gaggiuino' }),
  ).toBeVisible();
  // A machine that only imports turns on nothing for the scale.
  const [settings] =
    (await readStoredValue<Record<string, unknown>[]>(page, 'SETTINGS')) ?? [];
  expect(settings.wake_lock).toBe(before.wake_lock);

  expect(await storedPreparation(page, PREPARATIONS.espresso)).toMatchObject({
    name: PREPARATIONS.espresso,
    type: 'PORTAFILTER',
  });
});
