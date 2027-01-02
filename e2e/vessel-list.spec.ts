import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { expectScreenContract } from './support/a11y-contract';
import { expectNoAxeViolations } from './support/axe';
import { answerDeleteQuestion, dialogsClosed } from './support/beans';
import { associatedBrewCards } from './support/brew-list';
import {
  cardAction,
  cardBarAction,
  cardFacts,
  cardSubline,
  listCard,
  listCardButton,
  listNames,
  openCardMenu,
} from './support/list-cards';
import { readStoredValue } from './support/stored-values';
import { toast, toastButton, toastRunsOut } from './support/toast';
import {
  createVesselDataSet,
  startWithVessels,
  storedBrewVessels,
  storedVessel,
  storedVessels,
  vesselDetailPage,
  VESSELS,
} from './support/vessels';

/**
 * The vessels in the profile: a list like the waters, adding and
 * editing in a form whose change every brew with the vessel shows at once,
 * deleting one only after a question, with brews the one that names them, or
 * archiving it instead, and merging a typo into the vessel it means.
 */

function vesselField(page: Page, name: string) {
  return page.getByRole('textbox', { name, exact: true, disabled: false });
}

test('lists the vessels by name with empty weight and brews, and adds one', async ({
  page,
}) => {
  await startWithVessels(page);

  expect(await listNames(page)).toEqual([
    VESSELS.carafe,
    VESSELS.typo,
    VESSELS.mug,
  ]);
  // The empty weight stands at the end of the line with the brews.
  const carafe = listCard(page, VESSELS.carafe);
  expect((await cardSubline(carafe))[0]).toBe('3 brews');
  await expect(carafe.getByText('238\u00a0g', { exact: true })).toBeVisible();
  const mug = listCard(page, VESSELS.mug);
  expect(await cardSubline(mug)).toEqual([]);
  await expect(mug.getByText('310.5\u00a0g', { exact: true })).toBeVisible();
  await expect(listCardButton(page, VESSELS.mug)).toHaveAccessibleName(
    /^Mug ?, 310\.5 grams$/,
  );
  await expect(
    page.getByRole('button', { name: /^Archive, 1 vessel$/ }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Add vessel', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Add vessel' });
  await expect(form).toBeVisible();
  // A name already in the list is named, with the way to it.
  await vesselField(page, 'Name').fill(VESSELS.carafe.toLowerCase());
  // Name and weight are joined by no-break spaces.
  await expect(page.getByText(/^Already in the list:/)).toHaveText(
    new RegExp(`Already in the list: ${VESSELS.carafe}\\s·\\s238\\sg`),
  );
  await expect(
    page.getByRole('button', {
      name: `Choose this one, vessel ${VESSELS.carafe}`,
    }),
  ).toBeVisible();
  await vesselField(page, 'Name').fill('Glass');
  await expect(page.getByText(/^Already in the list:/)).toHaveCount(0);
  // A weight with a thousands separator is refused at its field.
  const weight = vesselField(page, 'Empty weight grams');
  await weight.fill('1.020');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(weight).toHaveAttribute('aria-invalid', 'true');
  await expect(weight).toHaveAccessibleDescription(
    'Weight in grams, e.g. 238 or 238.5',
  );
  await expect(form).toBeVisible();
  await weight.fill('182,5');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await dialogsClosed(page);

  await expect.poll(() => listNames(page)).toContain('Glass');
  const glass = await storedVessel(page, 'Glass');
  expect([glass?.weight, glass?.finished, glass?.sort_index]).toEqual([
    182.5,
    false,
    4,
  ]);
});

test('a vessel without a name says so and keeps its weight apart, also once it is opened', async ({
  page,
}) => {
  const data = createVesselDataSet();
  await startWithVessels(page, {
    ...data,
    // As the data update names a vessel that had a weight only.
    VESSEL: data.VESSEL.map((vessel) =>
      vessel.name === VESSELS.carafe ? { ...vessel, name: '238 g' } : vessel,
    ),
  });
  const unnamed = 'Vessel without a name';

  await expect(listCardButton(page, unnamed)).toHaveAccessibleName(
    /^Vessel without a name ?, 238 grams, 3 brews, /,
  );
  await listCardButton(page, unnamed).click();
  await expect(
    page.getByRole('button', {
      name: 'More actions for Vessel without a name, 238 grams',
    }),
  ).toBeVisible();
  expect(await cardFacts(listCard(page, unnamed))).toEqual([
    expect.stringMatching(/^Preparations: .+ \(3\)$/),
  ]);
  await expectScreenContract(page, { heading: 'Vessels' });
});

test('an edited vessel is the vessel of its brews at once; their quantities stay', async ({
  page,
}) => {
  const base = createVesselDataSet();
  // The brew form records the vessel and the brew cards show it.
  const data = {
    ...base,
    SETTINGS: [
      {
        ...base.SETTINGS[0],
        manage_parameters: { vessel: true },
        visible_list_view_parameters: { vessel: true, bean_type: true },
      },
    ],
  };
  await startWithVessels(page, data);

  await cardBarAction(page, VESSELS.carafe, 'Edit');
  await expect(page.getByRole('dialog', { name: 'Edit vessel' })).toBeVisible();
  await expect(
    page.getByText('Applies to all 3 brews with this vessel.'),
  ).toBeVisible();
  await vesselField(page, 'Name').fill('Hario jug');
  await vesselField(page, 'Empty weight grams').fill('240');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await dialogsClosed(page);

  await expect
    .poll(async () => (await storedVessel(page, 'Hario jug'))?.weight)
    .toBe(240);
  // The brews point at the vessel: nothing in them was written.
  expect(await readStoredValue(page, 'BREWS')).toEqual(data.BREWS);
  const jug = listCard(page, 'Hario jug');
  expect((await cardSubline(jug))[0]).toBe('3 brews');
  await expect(jug.getByText('240\u00a0g', { exact: true })).toBeVisible();

  // Its brews show the vessel by its name as it is now.
  await cardAction(page, 'Hario jug', /^Brews ?, 3$/);
  await expect(page.getByRole('dialog', { name: 'Brews' })).toBeVisible();
  await expect(
    associatedBrewCards(page).getByText('Hario jug', { exact: true }),
  ).toHaveCount(3);
});

test('the detail shows weight, brews and methods, and leads to the brews; the form is held to one head', async ({
  page,
}) => {
  await startWithVessels(page);
  await cardBarAction(page, VESSELS.carafe, 'All details');
  const detail = vesselDetailPage(page);

  await expect(
    detail.getByRole('heading', { level: 2, name: VESSELS.carafe }),
  ).toBeVisible();
  await expect(detail.getByText('238\u00a0g', { exact: true })).toBeVisible();
  await expect(
    detail.getByRole('list', { name: 'Preparations' }).getByRole('listitem'),
  ).toHaveText([/^.+,\s*3 brews$/]);
  await expectNoAxeViolations(page);

  await detail.getByRole('button', { name: /^Brews ?, 3$/ }).click();
  await expect(page.getByRole('dialog', { name: 'Brews' })).toBeVisible();
  await page.keyboard.press('Escape');
  await dialogsClosed(page);

  await detail.getByRole('button', { name: 'Edit vessel' }).click();
  await expect(page.getByRole('dialog', { name: 'Edit vessel' })).toBeVisible();
  await expectNoAxeViolations(page);
  await vesselField(page, 'Name').fill('');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(vesselField(page, 'Name')).toBeFocused();
  await expect(vesselField(page, 'Name')).toHaveAccessibleDescription(
    'Please enter a name.',
  );
});

test('a vessel moves up and down in the order of its own', async ({ page }) => {
  await startWithVessels(page);
  await page.getByRole('button', { name: /^Sort and filter, / }).click();
  await page.getByRole('radio', { name: /^Custom sort/ }).click();
  await page.getByRole('button', { name: 'Set sort order' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Set sort order' }),
  ).toBeVisible();
  const move = (name: string, way: 'up' | 'down') =>
    page.getByRole('button', { name: `Move ${name} ${way}` });
  await expect(move(VESSELS.carafe, 'up')).toBeDisabled();
  await expect(move(VESSELS.mug, 'down')).toBeDisabled();
  await expectNoAxeViolations(page);

  await move(VESSELS.carafe, 'down').click();

  await expect
    .poll(async () => (await storedVessel(page, VESSELS.carafe))?.sort_index)
    .toBe(1);
});

test('deleting a vessel with brews asks first: cancel, archive instead, or reset it in its brews', async ({
  page,
}) => {
  const data = createVesselDataSet();
  const carafe = data.VESSEL[0];
  await startWithVessels(page, data);
  const question = page.getByRole('dialog', {
    name: `Delete “${VESSELS.carafe}”?`,
  });

  await openCardMenu(page, VESSELS.carafe);
  // The sheet is described by the line below its title, read in words.
  await expect(
    page.getByRole('dialog', { name: VESSELS.carafe }),
  ).toHaveAccessibleDescription('238 grams, 3 brews');
  await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
  await expect(question).toBeVisible();
  await expect(
    page.getByText(
      'Are you sure? The vessel will be reset to none in 3 brews.',
      { exact: false },
    ),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await dialogsClosed(page);
  expect(await storedVessels(page)).toEqual(data.VESSEL);

  await cardAction(page, VESSELS.carafe, 'Delete');
  await page.getByRole('button', { name: 'Archive instead' }).click();
  await expect(toast(page, `“${VESSELS.carafe}” archived`)).toBeVisible();
  await expect
    .poll(async () => (await storedVessel(page, VESSELS.carafe))?.finished)
    .toBe(true);
  expect(await listNames(page)).toEqual([VESSELS.typo, VESSELS.mug]);

  await page.getByRole('button', { name: /^Archive, 2 vessels$/ }).click();
  await expect(
    page.getByRole('button', { name: /^Sort and filter, .*, 1 filter set$/ }),
  ).toHaveCount(1);
  // The archive as in the other lists: its chip with the count, and "+".
  await expect(
    page.getByRole('paragraph').filter({ hasText: '2 of 4 vessels' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Add vessel', exact: true }),
  ).toBeVisible();
  await cardAction(page, VESSELS.carafe, 'Delete');
  // Archived already: nothing to archive instead.
  await expect(
    page.getByRole('button', { name: 'Delete anyway' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Archive instead' }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Delete anyway' }).click();
  await expect(toast(page, `“${VESSELS.carafe}” deleted`)).toBeVisible();
  await toastRunsOut(page, `“${VESSELS.carafe}” deleted`);

  await expect
    .poll(async () => (await storedVessel(page, VESSELS.carafe)) === undefined)
    .toBe(true);
  // Every brew stays; those with the vessel are left without one.
  expect(await storedBrewVessels(page)).not.toContain(carafe.config.uuid);
});

test('a vessel without brews is deleted after the plain question, with Undo', async ({
  page,
}) => {
  await startWithVessels(page);

  await cardAction(page, VESSELS.mug, 'Delete');
  await answerDeleteQuestion(page, VESSELS.mug, 'No');
  expect(await listNames(page)).toContain(VESSELS.mug);

  await cardAction(page, VESSELS.mug, 'Delete');
  await answerDeleteQuestion(page, VESSELS.mug, 'Yes');
  await expect(toast(page, `“${VESSELS.mug}” deleted`)).toBeVisible();
  expect(await listNames(page)).toEqual([VESSELS.carafe, VESSELS.typo]);
  await toastButton(page, `“${VESSELS.mug}” deleted`, 'Undo').click();

  await expect.poll(() => listNames(page)).toContain(VESSELS.mug);
  expect(await storedVessel(page, VESSELS.mug)).toBeDefined();
});

test('merging a typo in one sheet moves its brews to this vessel and archives it', async ({
  page,
}) => {
  const data = createVesselDataSet();
  const [carafe, typo] = data.VESSEL;
  await startWithVessels(page, data);

  await cardAction(page, VESSELS.carafe, 'Merge vessels');
  // The content of an Ionic sheet is slotted, not inside its dialog
  // element: found on the page, as in the delete sheet above.
  await expect(
    page.getByRole('dialog', { name: 'Merge vessels' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Merge vessels' }),
  ).toBeFocused();
  const go = page.getByRole('button', { name: 'Merge', exact: true });
  await expect(go).toBeDisabled();
  await page
    .getByRole('group', { name: `Which vessels go into “${VESSELS.carafe}”?` })
    .getByRole('checkbox', { name: new RegExp(`^${VESSELS.typo}`) })
    .click();
  await expect(
    page.getByRole('status').filter({ hasText: 'brew then has' }),
  ).toHaveText(`1 brew then has the vessel “${VESSELS.carafe}”.`);
  await go.click();
  await dialogsClosed(page);

  await expect(toast(page, `Merged into “${VESSELS.carafe}”.`)).toBeVisible();
  await expect
    .poll(async () => (await storedVessel(page, VESSELS.typo))?.finished)
    .toBe(true);
  const brews = await storedBrewVessels(page);
  expect(brews.filter((uuid) => uuid === carafe.config.uuid)).toHaveLength(4);
  expect(brews).not.toContain(typo.config.uuid);
  expect(await listNames(page)).toEqual([VESSELS.carafe, VESSELS.mug]);
});
