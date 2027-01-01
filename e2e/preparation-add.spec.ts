import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { expectNoAxeViolations, settle } from './support/axe';
import { dialogsClosed } from './support/beans';
import { showScreen } from './support/navigation';
import {
  addToolInForm,
  createPreparationDataSet,
  dialogTitled,
  formName,
  preparationForm,
  preparationNames,
  PREPARATIONS,
  seededPreparation,
  startAppWith,
  startWithPreparations,
  storedPreparations,
  toolChips,
  toolSuggestions,
} from './support/preparations';
import { readStoredValue } from './support/stored-values';
import { text } from './support/texts';
import { toast } from './support/toast';

/**
 * Adding a preparation method: the types as a grid of pictures in their groups,
 * then the one form of a method, which asks once what the method records. A new method is
 * stored at the end, so it comes last on the unsorted page.
 */

interface StoredParameters {
  use_custom_parameters: boolean;
  manage_parameters: Record<string, boolean>;
  default_last_coffee_parameters: Record<string, boolean>;
}

const grid = (page: Page) => dialogTitled(page, 'Choose type');

async function openTypes(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Add preparation' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Choose type' }),
  ).toBeVisible();
}

async function chooseType(page: Page, type: string): Promise<void> {
  await openTypes(page);
  await grid(page).getByRole('button', { name: type, exact: true }).click();
  await expect(formName(page)).toBeVisible();
}

test('the type grid shows the types in their groups, the machines with how they are reached', async ({
  page,
}) => {
  await startWithPreparations(page);
  await openTypes(page);

  await expect(grid(page).getByRole('heading', { level: 2 })).toHaveText([
    'Pourover 21',
    'Immersion 7',
    'Espresso 12',
    'Pot & machine 8',
  ]);
  const pourOver = grid(page).getByRole('group', { name: 'Pourover' });
  await expect(pourOver.getByRole('button').first()).toHaveAccessibleName(
    'V60',
  );
  await expect(
    grid(page).getByRole('button', { name: 'Meticulous, Machine, Wi-Fi' }),
  ).toBeVisible();
  await expect(
    grid(page).getByRole('button', { name: 'Gaggiuino, Machine, import only' }),
  ).toBeVisible();
  const own = grid(page)
    .getByRole('group', { name: 'Pot & machine' })
    .getByRole('button');
  await expect(own.last()).toHaveAccessibleName('Own preparation');

  await expectNoAxeViolations(page);

  // The strip shows one group and counts what each holds.
  const strip = grid(page).getByRole('radiogroup', { name: 'Filter by style' });
  await expect(strip.getByRole('radio')).toHaveText([
    'All 48',
    'Pourover 21',
    'Immersion 7',
    'Espresso 12',
    'Pot & machine 8',
  ]);
  await strip.getByRole('radio', { name: 'All 48' }).press('ArrowLeft');
  await expect(
    strip.getByRole('radio', { name: 'Pot & machine 8' }),
  ).toBeFocused();
  await expect(grid(page).getByRole('heading', { level: 2 })).toHaveText([
    'Pot & machine 8',
  ]);
  await grid(page).getByRole('searchbox').fill('chemex');
  await grid(page).getByRole('button', { name: 'Search all types' }).click();
  await expect(
    grid(page).getByRole('button', { name: 'Chemex', exact: true }),
  ).toBeFocused();

  // The search keeps the types a word of whose name starts with it.
  await grid(page).getByRole('searchbox').fill('press');
  await expect
    .poll(() =>
      grid(page)
        .getByRole('group')
        .getByRole('button')
        .evaluateAll((tiles) =>
          tiles.map((tile) => tile.getAttribute('aria-label')),
        ),
    )
    .toEqual(['Delter Press', 'French Press']);

  await grid(page).getByRole('button', { name: 'Close' }).click();
  await dialogsClosed(page);
  await expect.poll(() => storedPreparations(page)).toHaveLength(4);
});

test('the focus stays in the dialog: in the search after its reset, on the title of the form after a type', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await startWithPreparations(page);
  await openTypes(page);
  const search = grid(page).getByRole('searchbox');
  const reset = grid(page).getByRole('button', { name: 'Reset search' });

  await search.fill('kemex');
  await reset.click();
  await expect(search).toBeFocused();

  // Further down the bar holds the search.
  await grid(page)
    .getByRole('button', { name: 'Own preparation', exact: true })
    .scrollIntoViewIfNeeded();
  const open = grid(page).getByRole('button', { name: 'Search types' });
  await open.click();
  await expect(search).toBeFocused();
  await search.fill('kemex');
  await reset.click();
  await expect(
    grid(page).getByRole('button', { name: 'V60', exact: true }),
  ).toBeVisible();
  await expect(search).toBeFocused();

  // Escape closes the search, not the dialog around it.
  await search.press('Escape');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Choose type' }),
  ).toBeVisible();
  await expect(
    grid(page).getByRole('button', { name: 'Close', exact: true }),
  ).toBeVisible();

  await grid(page).getByRole('button', { name: 'V60', exact: true }).click();
  await expect(
    preparationForm(page).getByRole('heading', { level: 1 }),
  ).toBeFocused();
});

for (const language of ['en', 'de'] as const) {
  test(`no name of a type breaks inside a word but where it is told to, in ${language}`, async ({
    page,
  }) => {
    const data = createPreparationDataSet();
    data.SETTINGS[0].language = language;
    await startAppWith(page, data);
    await expect(
      page.getByRole('heading', { level: 1, name: text(language, 'NAV_HOME') }),
    ).toBeVisible();
    await showScreen(page, '/home/preparations');
    await page
      .getByRole('button', { name: text(language, 'ADD_PREPARATION') })
      .click();
    const types = dialogTitled(page, text(language, 'PREPARATION_TYPE_CHOOSE'));
    const tiles = types.getByRole('group').getByRole('button');
    await expect(tiles).toHaveCount(48);
    const broken = () =>
      tiles.evaluateAll((all) =>
        all.flatMap((tile) => {
          const text = tile.querySelector('.name')!.firstChild as Text;
          return [...text.data.matchAll(/[^\s\u00ad]+/g)]
            .filter((part) => {
              const range = document.createRange();
              // The first letter of a part also has the hyphen before it.
              range.setStart(text, part.index + 1);
              range.setEnd(text, part.index + part[0].length);
              const tops = [...range.getClientRects()].map(({ top }) =>
                Math.round(top),
              );
              return new Set(tops).size > 1;
            })
            .map(([part]) => part);
        }),
      );

    for (const [width, height, textSize] of [
      [1180, 820, ''],
      [951, 669, ''],
      [320, 700, ''],
      [320, 700, '200%'],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.evaluate((size) => {
        document.documentElement.style.fontSize = size;
      }, textSize);
      await expect.poll(broken, `${width} ${textSize}`).toEqual([]);
    }
  });
}

test('a known type is added with its name, style, accessories and the fields of its preset', async ({
  page,
}) => {
  const data = createPreparationDataSet();
  // The metal filter hangs first on the V60, the paper filter made more brews.
  const v60 = seededPreparation(data, PREPARATIONS.v60);
  v60.tools = [...v60.tools].reverse();
  await startWithPreparations(page, data);

  await chooseType(page, 'Chemex');
  await expect(formName(page)).toHaveValue('Chemex');
  await expect(
    preparationForm(page).getByRole('button', { name: /^Type, / }),
  ).toHaveAccessibleName('Type, Chemex');
  await expect(
    preparationForm(page).getByRole('button', { name: /^Preparation style, / }),
  ).toHaveAccessibleName('Preparation style, Pourover');
  // The tools of the pour-over V60 are suggested, the most brewed first.
  await expect.poll(() => toolChips(page)).toEqual([]);
  await expect(
    preparationForm(page).getByRole('group', {
      name: 'Suggestions for Chemex',
    }),
  ).toBeVisible();
  await expect
    .poll(() => toolSuggestions(page))
    .toEqual(['Add Paper filter', 'Add Metal filter']);
  await expect(
    preparationForm(page).getByRole('radio', {
      name: 'The essentials, 10 fields',
    }),
  ).toBeChecked();

  await preparationForm(page)
    .getByRole('button', { name: 'Add Paper filter' })
    .click();
  await expect(
    preparationForm(page).getByRole('button', { name: 'Paper filter' }),
  ).toBeFocused();
  await addToolInForm(page, 'Cloth');
  await expect
    .poll(() => toolChips(page))
    .toEqual(['Paper filter ✓', 'Cloth ✓']);
  await expect.poll(() => toolSuggestions(page)).toEqual(['Add Metal filter']);
  await formName(page).fill('Chemex 6 cups');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(toast(page, 'Preparation added successfully')).toBeVisible();
  await dialogsClosed(page);
  // Unused, so after the used ones, by name.
  await expect
    .poll(() => preparationNames(page))
    .toEqual([
      PREPARATIONS.espresso,
      PREPARATIONS.v60,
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
    use_custom_parameters: true,
    attachments: [],
    tools: [
      {
        name: 'Paper filter',
        archived: false,
        config: { uuid: expect.any(String) },
      },
      { name: 'Cloth', archived: false, config: { uuid: expect.any(String) } },
    ],
    config: {
      uuid: expect.any(String),
      rev: 1,
      updated_by: device?.device_id,
    },
  });
  // "The essentials" of a pour-over: no first drop, but water and temperature.
  const parameters = added as unknown as StoredParameters;
  expect(parameters.manage_parameters.coffee_first_drip_time).toBe(false);
  expect(parameters.manage_parameters.brew_quantity).toBe(true);
  expect(parameters.manage_parameters.brew_temperature).toBe(true);
  expect(parameters.manage_parameters.mill_speed).toBe(false);
});

test('the first accessory leaves what is below it in its place, also near the start of the form', async ({
  page,
}) => {
  await startWithPreparations(page);
  await chooseType(page, 'V60');
  const below = preparationForm(page).getByRole('heading', {
    name: 'What do you record?',
  });
  const sentence = preparationForm(page).getByText(
    text('en', 'PREPARATION_TOOLS_INFORMATION'),
  );
  const top = async () => (await below.boundingBox())!.y;
  const tap = async (name: string) => {
    const chip = preparationForm(page).getByRole('button', { name });
    // In view first, so that the tap itself does not scroll.
    await chip.hover();
    await settle(page);
    const before = await top();
    await chip.click();
    return before;
  };

  let before = await tap('Add Paper filter');
  await expect(sentence).toHaveCount(0);
  await settle(page);
  expect(Math.abs((await top()) - before)).toBeLessThanOrEqual(1);

  before = await tap('Paper filter');
  await expect(sentence).toBeVisible();
  await settle(page);
  expect(Math.abs((await top()) - before)).toBeLessThanOrEqual(1);
});

test('an espresso method records the beverage instead of the water; "As template" follows the template', async ({
  page,
}) => {
  await startWithPreparations(page);

  await chooseType(page, 'Espresso Machine');
  await expect(
    preparationForm(page).getByRole('button', { name: /^Preparation style, / }),
  ).toHaveAccessibleName('Preparation style, Espresso');
  await page.getByRole('button', { name: 'Save' }).click();
  await dialogsClosed(page);
  const espresso = (await storedPreparations(page)).at(
    -1,
  ) as unknown as StoredParameters & { name: string; type: string };
  expect([espresso.name, espresso.type]).toEqual([
    'Espresso Machine',
    'PORTAFILTER',
  ]);
  expect(espresso.manage_parameters.brew_beverage_quantity).toBe(true);
  expect(espresso.manage_parameters.brew_quantity).toBe(false);

  await chooseType(page, 'Aeropress');
  await preparationForm(page)
    .getByRole('radio', { name: /^As template/ })
    .click();
  await page.getByRole('button', { name: 'Save' }).click();
  await dialogsClosed(page);
  const aeropress = (await storedPreparations(page)).at(
    -1,
  ) as unknown as StoredParameters;
  expect(aeropress.use_custom_parameters).toBe(false);
});

test('an own method needs a name; closing without changes adds nothing', async ({
  page,
}) => {
  const data = createPreparationDataSet();
  await startWithPreparations(page, data);

  await chooseType(page, 'Own preparation');
  await expect(formName(page)).toHaveValue('');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(formName(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(
    preparationForm(page).getByText('Please enter a name.'),
  ).toBeVisible();
  await expect.poll(() => storedPreparations(page)).toEqual(data.PREPARATION);

  await formName(page).fill('Ibrik');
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

  await chooseType(page, 'Chemex');
  await preparationForm(page).getByRole('button', { name: 'Close' }).click();
  await dialogsClosed(page);
  await expect.poll(() => storedPreparations(page)).toHaveLength(5);
});

test('a machine goes on with connecting it after "Next: connect"', async ({
  page,
}) => {
  await startWithPreparations(page);

  await chooseType(page, 'Meticulous, Machine, Wi-Fi');
  await expect(
    preparationForm(page).getByText('Wi-Fi · connected in the next step'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Next: connect' }).click();

  await expect(
    page.getByRole('heading', { level: 1, name: 'Connect machine' }),
  ).toBeVisible();
  const added = (await storedPreparations(page)).at(-1)!;
  expect([added.name, added.type]).toEqual(['Meticulous', 'METICULOUS']);
});
