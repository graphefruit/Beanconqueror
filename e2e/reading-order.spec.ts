import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import {
  backToBrews,
  BEVERAGE,
  BREW_TEST_START,
  brewAction,
  brewField,
  openAddBrew,
  openFieldsTemplate,
  setInForm,
  WATER,
} from './support/brew-form';
import {
  detailGroup,
  detailGroupNames,
  details,
  detailTerms,
} from './support/details';
import { startWithFirstBrew } from './support/first-brew';
import { tabOrder } from './support/layout';

/**
 * Screen readers (VoiceOver, TalkBack) and the Tab key follow the markup,
 * not the screen. The brew form therefore has to place its fields in the
 * configured order in the markup itself, and the brew details their groups
 * and values as they stand on screen, so blind users hear them in the order
 * sighted users see them. Each test starts
 * like the brew parameter tests: one bean, a V60, one grinder and one brew.
 */

// Setup plus several page changes per test; under parallel load this can
// exceed the default 30 s.
test.describe.configure({ timeout: 60_000 });

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: BREW_TEST_START });
});

async function top(locator: Locator): Promise<number> {
  const box = await locator.boundingBox();
  expect(box, 'element has a layout box').not.toBeNull();
  return box!.y;
}

/**
 * Starts with "Brew Temperature" sorted above "Bean Type" in the global
 * order. The order is stored before the start rather than dragged: the drag
 * itself is covered in brew-parameters.spec.ts, and in WebKit on CI it made
 * these tests flaky.
 */
async function startWithBrewTemperatureFirst(page: Page): Promise<void> {
  await startWithFirstBrew(page, BREW_TEST_START, (data) => {
    data.SETTINGS[0].brew_order.before.brew_temperature = 0;
    // A temperature the details can show.
    data.BREWS[0].brew_temperature = 93;
  });
}

/** The dialog on top. */
function topModal(page: Page): Locator {
  // Ionic projects modal content into the dialog through a slot, so the
  // cards are found below the modal element rather than its dialog role.
  return page.locator('ion-modal').last();
}

/** The cards of the fields of the dialog on top, around the blocks. */
function fieldCards(page: Page): Locator {
  return topModal(page).locator('ion-card.brew-fields');
}

interface Row {
  label: string;
  top: number;
}

/**
 * The rows of the fields in the order of the markup, with their position on
 * screen. The closing spacers are left out, and so are rows without height,
 * which have no place on screen to compare.
 */
async function rowsOf(cards: Locator): Promise<Row[]> {
  return cards.evaluateAll((elements) =>
    elements
      .flatMap((element) => [...element.children])
      .filter((row) => !row.classList.contains('last-item'))
      .map((row) => {
        const box = row.getBoundingClientRect();
        // Ionic keeps the label of inputs and selects in a property.
        const control = row.querySelector<Element & { label?: string }>(
          'ion-input, ion-select, ion-textarea',
        );
        const text =
          control?.label ||
          row.querySelector('.field-label')?.textContent ||
          row.querySelector('ion-label')?.textContent ||
          row.textContent ||
          row.tagName.toLowerCase();
        return {
          label: text.trim().replace(/\s+/g, ' '),
          top: box.top,
          height: box.height,
        };
      })
      .filter((row) => row.height > 0)
      .map(({ label, top }) => ({ label, top })),
  );
}

/**
 * Expects the fields to be listed in the markup in the order they are shown
 * from top to bottom, one list without sections, and returns that order.
 */
async function expectReadingOrder(page: Page): Promise<string[]> {
  const cards = fieldCards(page);
  await expect(cards.first()).toBeVisible();
  for (const name of ['Before brewing', 'While brewing', 'After brewing']) {
    await expect(topModal(page).getByText(name, { exact: true })).toHaveCount(
      0,
    );
  }
  const rows = await rowsOf(cards);
  const markup = rows.map((row) => row.label);
  const screen = [...rows]
    .sort((a, b) => a.top - b.top)
    .map((row) => row.label);
  expect(markup, 'markup order equals screen order').toEqual(screen);
  return markup;
}

test('the brew form reads its fields in the sorted order', async ({
  page,
}, testInfo) => {
  await startWithBrewTemperatureFirst(page);
  await openAddBrew(page);

  expect((await expectReadingOrder(page)).slice(0, 6)).toEqual([
    'Brew Temperature',
    'Bean Type',
    'Dose (g)',
    'Grinder',
    'Grind Setting',
    'Preparation',
  ]);

  await testInfo.attach('brew form (aria snapshot)', {
    body: await topModal(page).ariaSnapshot(),
    contentType: 'text/plain',
  });
});

test('the brew details read their groups and values in the order shown, whatever the order of the form', async ({
  page,
}, testInfo) => {
  await startWithBrewTemperatureFirst(page);
  await brewAction(page, 'Details');

  // Groups by topic in a fixed order; the order of the form stays there.
  expect(await detailGroupNames(page)).toEqual([
    'Beans',
    'Recipe',
    'Grinding',
    'Result',
    'Equipment',
  ]);
  const recipe = await detailTerms(detailGroup(page, 'Recipe'));
  expect(recipe[0]).toBe('Dose → amount');
  expect(recipe.indexOf('Brew Temperature')).toBeGreaterThan(0);
  // The markup reads groups and values as they stand on screen: top to
  // bottom, in a row from the start.
  const order = await details(page)
    .getByRole('term')
    .evaluateAll((terms) =>
      terms
        .map((term) => term.getBoundingClientRect())
        .filter((box) => box.height > 0)
        .map((box) => [Math.round(box.top), Math.round(box.left)]),
    );
  expect(order, 'markup order equals screen order').toEqual(
    [...order].sort(([topA, leftA], [topB, leftB]) =>
      topA === topB ? leftA - leftB : topA - topB,
    ),
  );

  await testInfo.attach('brew details (aria snapshot)', {
    body: await topModal(page).ariaSnapshot(),
    contentType: 'text/plain',
  });
});

test('the brew graph stays in the brew form when the brew time is hidden', async ({
  page,
}) => {
  await startWithFirstBrew(page, BREW_TEST_START);
  await openFieldsTemplate(page);
  await setInForm(page, 'Brew time', false);
  await backToBrews(page);

  await openAddBrew(page);
  await expect(brewField(page, 'Bloom Time / Pre-infusion')).toBeVisible();
  // The graph runs the brew with connected devices (scale, pressure, brew by
  // weight) as a block beside the fields, with the timer that records the
  // brew. The web build reports the scale as connected, so the block offers
  // the controls of the graph.
  await expect(topModal(page).locator('brew-brewing-graph')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Start timer' })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Maximize flow graph' }),
  ).toBeVisible();
  await expectReadingOrder(page);
});

test('Tab moves through the brew form in the sorted order', async ({
  page,
}) => {
  await startWithBrewTemperatureFirst(page);
  await openAddBrew(page);

  const fields = [
    brewField(page, 'Brew Temperature'),
    page.getByRole('button', { name: /^Bean Type, / }),
    brewField(page, 'Dose (g)'),
    page.getByRole('button', { name: /^Grinder, / }),
    brewField(page, 'Grind Setting'),
    page.getByRole('button', { name: /^Preparation, / }),
  ];
  const tops: number[] = [];
  for (const field of fields) {
    tops.push(await top(field));
  }
  expect(tops, 'fields are listed in screen order').toEqual(
    [...tops].sort((a, b) => a - b),
  );

  // Starting at the dialog header.
  expect(
    await tabOrder(page, fields),
    'fields in the order Tab reaches them',
  ).toEqual([0, 1, 2, 3, 4, 5]);
});

test('Tab reaches the buttons beside a field right after the field', async ({
  page,
}) => {
  await startWithFirstBrew(page, BREW_TEST_START);
  await openAddBrew(page);

  const controls = [
    page.getByRole('button', { name: /^Bean Type, / }),
    brewField(page, 'Dose (g)'),
    page.getByRole('button', { name: /^Grinder, / }),
    brewField(page, WATER),
    brewField(page, BEVERAGE),
    page.getByRole('button', { name: 'Calculate beverage quantity' }),
  ];
  // Each control lies below the one before it, or beside it to the right.
  let previous:
    { x: number; y: number; width: number; height: number } | undefined;
  for (const control of controls) {
    const box = (await control.boundingBox())!;
    if (previous) {
      const below = box.y >= previous.y + previous.height - 1;
      const beside =
        box.y < previous.y + previous.height &&
        box.x >= previous.x + previous.width - 1;
      expect(below || beside, 'controls are listed in screen order').toBe(true);
    }
    previous = box;
  }

  expect(
    await tabOrder(page, controls, 80),
    'controls in the order Tab reaches them',
  ).toEqual([0, 1, 2, 3, 4, 5]);
});
