import { expect, test } from './fixtures';
import { setDarkTheme } from './support/axe';
import { dialogsClosed } from './support/beans';
import { brewAction } from './support/brew-form';
import { contrast, type Rgb } from './support/colour';
import {
  CUPPING_VALUES,
  cuppingAromas,
  cuppingField,
  cuppingNetDots,
  cuppingPage,
  cuppingScore,
  cuppingSheet,
  cuppingStep,
  flavorRow,
  flavorSheet,
  openBeanCupping,
  openBrewCupping,
  SEEDED_CUPPING,
  SEEDED_FLAVOR,
  startForCupping,
  storedBeanCupping,
  storedBrewCupping,
} from './support/cupping';
import { detailDefinition, detailGroup, detailValue } from './support/details';
import { answerDiscardQuestion } from './support/discard';
import { toast } from './support/toast';

/**
 * The cupping of a brew and of a bean on one page: its aromas, the sheet of
 * eleven values with − and + and a field each, the score and the note; the
 * aroma sheet; and the cupping in the details, to read and from there to edit.
 */

// Opening the page and saving take longer under parallel load.
test.describe.configure({ timeout: 60_000 });

test('the page shows the stored values, their score and the aromas', async ({
  page,
}) => {
  await startForCupping(page, {
    brew: { cupping: SEEDED_CUPPING, cupped_flavor: SEEDED_FLAVOR },
  });
  await openBrewCupping(page);

  await expect(
    page.getByRole('heading', { level: 1, name: 'Tasting' }),
  ).toBeVisible();
  for (const [key, label] of CUPPING_VALUES) {
    await expect(cuppingField(page, label)).toHaveValue(
      SEEDED_CUPPING[key].toFixed(1),
    );
  }
  // The score adds all eleven, the cupper's correction included.
  await expect(cuppingScore(page)).toHaveText('75.5');
  await expect(
    cuppingPage(page).getByText('of 110', { exact: true }),
  ).toBeVisible();
  for (const aroma of ['Lime', 'Green apple', 'Hibiscus']) {
    await expect(cuppingAromas(page)).toContainText(aroma);
  }
  await expect(
    cuppingPage(page).getByRole('textbox', { name: 'Cupping note' }),
  ).toHaveValue('Juicy');
});

test('a brew never cupped shows no values; − and + start at 5, a typed value counts', async ({
  page,
}) => {
  await startForCupping(page);
  await openBrewCupping(page);

  await expect(cuppingField(page, 'Body')).toHaveValue('');
  await expect(cuppingScore(page)).toHaveText('–');
  await expect(cuppingNetDots(page)).toHaveCount(0);
  await cuppingStep(page, 'Body', 'decrease').click();
  await expect(cuppingField(page, 'Body')).toHaveValue('5.0');
  // The net beside the score answers from the first value on.
  await expect(cuppingNetDots(page)).toHaveCount(1);
  await cuppingStep(page, 'Body', 'increase').click();
  await expect(cuppingField(page, 'Body')).toHaveValue('5.5');
  await cuppingField(page, 'Finish').fill('7.5');
  await cuppingField(page, 'Finish').press('Enter');
  await expect(cuppingField(page, 'Sweetness')).toBeFocused();
  await expect(cuppingScore(page)).toHaveText('13.0');
  await expect(
    cuppingPage(page).getByText('2 of 10 features', { exact: true }),
  ).toBeVisible();
  await expect(cuppingNetDots(page)).toHaveCount(2);

  await cuppingPage(page).getByRole('button', { name: 'Save' }).click();
  await expect(toast(page, 'Cupping saved')).toBeVisible();
  await dialogsClosed(page);
  const stored = await storedBrewCupping(page);
  expect(stored.cupping.body).toBe(5.5);
  expect(stored.cupping.finish).toBe(7.5);
  // Values not touched keep what was stored.
  expect(stored.cupping.flavor).toBe(0);
});

test('leaving with changes asks first and drops them on yes', async ({
  page,
}) => {
  await startForCupping(page, { brew: { cupping: SEEDED_CUPPING } });
  const before = await storedBrewCupping(page);
  await openBrewCupping(page);
  await cuppingStep(page, 'Finish', 'increase').click();
  await cuppingPage(page).getByRole('button', { name: 'Close' }).click();
  await answerDiscardQuestion(page, 'Keep editing');
  await expect(cuppingField(page, 'Finish')).toHaveValue('7.5');
  await expect(page.getByRole('alertdialog')).toHaveCount(0);

  await cuppingPage(page).getByRole('button', { name: 'Close' }).click();
  await answerDiscardQuestion(page, 'Discard');
  await dialogsClosed(page);
  expect(await storedBrewCupping(page)).toEqual(before);
});

test('aromas ticked in the sheet count on the page and are saved once', async ({
  page,
}) => {
  await startForCupping(page);
  await openBrewCupping(page);
  await cuppingPage(page)
    .getByRole('button', { name: 'Add aromas/flavors' })
    .click();
  const search = flavorSheet(page).getByRole('searchbox', {
    name: 'Search flavors',
  });
  // A trial click waits until the sheet has stopped sliding in.
  await search.click({ trial: true });
  const before = await search.boundingBox();
  await search.fill('lime');
  await expect(
    flavorSheet(page).getByRole('checkbox', { name: /^Lime\b/ }),
  ).toBeVisible();
  // The sheet keeps its height: the search field stays where it was.
  expect((await search.boundingBox())?.y).toBe(before?.y);
  await flavorSheet(page)
    .getByRole('checkbox', { name: /^Lime\b/ })
    .click();
  // An own aroma still typed counts as well, also when the sheet is left
  // with Escape (or swiped away) instead of its button.
  await flavorSheet(page)
    .getByRole('textbox', { name: 'Individual aroma' })
    .fill('Malt');
  await page.keyboard.press('Escape');
  await expect(flavorSheet(page)).toHaveCount(0);
  await expect(cuppingAromas(page)).toHaveText('Lime · Malt');

  await cuppingPage(page).getByRole('button', { name: 'Save' }).click();
  await dialogsClosed(page);
  const stored = await storedBrewCupping(page);
  expect(stored.cupped_flavor.predefined_flavors).toEqual({ '4': true });
  expect(stored.cupped_flavor.custom_flavors).toEqual(['Malt']);
});

test('the stripe of every aroma, also a near-white one, stands out from its row', async ({
  page,
}) => {
  await startForCupping(page);
  await openBrewCupping(page);
  await cuppingPage(page)
    .getByRole('button', { name: 'Add aromas/flavors' })
    .click();
  const sheet = flavorSheet(page);
  // Cream is the palest colour of the wheel; Sweet & Sugary a pale group, tinted in its colour.
  for (const name of ['Sweet & Roasting Notes', 'Sweet & Sugary']) {
    await sheet.getByRole('button', { name: new RegExp(`^${name}: `) }).click();
  }
  for (const dark of [false, true]) {
    await setDarkTheme(page, dark);
    for (const name of ['Cream', 'Sweet & Sugary']) {
      const { ring, row, width } = await flavorRow(page, name).evaluate(
        (element) => {
          // Lays the colours over each other as drawn and reads the result.
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = 1;
          const context = canvas.getContext('2d', {
            willReadFrequently: true,
          }) as CanvasRenderingContext2D;
          const paint = (...colours: string[]): number[] => {
            for (const colour of colours) {
              context.fillStyle = colour;
              context.fillRect(0, 0, 1, 1);
            }
            return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)];
          };
          const surface = getComputedStyle(
            element.closest('ion-content') as Element,
          ).getPropertyValue('--background');
          const rowBackground = getComputedStyle(element).backgroundColor;
          const stripe = getComputedStyle(element, '::before');
          return {
            row: paint(surface, rowBackground),
            ring: paint(
              surface,
              rowBackground,
              stripe.boxShadow.split(' 0px')[0],
            ),
            width: parseFloat(stripe.width),
          };
        },
      );
      expect(contrast(ring as Rgb, row as Rgb)).toBeGreaterThanOrEqual(3);
      expect(width).toBeGreaterThanOrEqual(6);
    }
  }
});

test('the brew details show the cupping to read and open it for editing', async ({
  page,
}) => {
  await startForCupping(page, {
    brew: { cupping: SEEDED_CUPPING, cupped_flavor: SEEDED_FLAVOR },
  });
  await brewAction(page, 'Details');
  const result = detailGroup(page, 'Result');
  await expect(detailValue(page, 'Cupping note', result)).toHaveText('Juicy');
  await expect(detailValue(page, 'Aromas', result)).toContainText('Lime');
  await detailDefinition(page, 'Tasting', result)
    .getByRole('button', { name: '75.5 of 110' })
    .click();
  await expect(
    cuppingSheet(page).getByText('75.5', { exact: true }),
  ).toBeVisible();
  await cuppingSheet(page).getByRole('button', { name: 'Edit' }).click();
  await expect(cuppingScore(page)).toHaveText('75.5');
});

test('a brew without cupping leads from its details to cupping it', async ({
  page,
}) => {
  await startForCupping(page);
  await brewAction(page, 'Details');
  await detailDefinition(page, 'Tasting', detailGroup(page, 'Result'))
    .getByRole('button', { name: 'Cupping' })
    .click();
  await expect(cuppingField(page, 'Body')).toHaveValue('');
});

test('a bean is cupped on the same page and saved on the bean', async ({
  page,
}) => {
  await startForCupping(page, {
    bean: { cupping: SEEDED_CUPPING, cupped_flavor: SEEDED_FLAVOR },
  });
  const brewBefore = await storedBrewCupping(page);
  await openBeanCupping(page);
  await expect(cuppingScore(page)).toHaveText('75.5');
  await cuppingStep(page, 'Sweetness', 'increase').click();
  await expect(cuppingScore(page)).toHaveText('76.0');

  await cuppingPage(page).getByRole('button', { name: 'Save' }).click();
  await expect(toast(page, 'Cupping saved')).toBeVisible();
  await dialogsClosed(page);
  expect((await storedBeanCupping(page)).cupping).toEqual({
    ...SEEDED_CUPPING,
    sweetness: 9,
  });
  expect(await storedBrewCupping(page)).toEqual(brewBefore);
});

test('on a tablet the sheet of values keeps its steppers on one line', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await startForCupping(page, { brew: { cupping: SEEDED_CUPPING } });
  await openBrewCupping(page);
  const sheet = cuppingPage(page).getByRole('region', {
    name: 'Systematic cupping',
  });
  const box = await sheet.boundingBox();
  const field = await cuppingField(page, 'Body').boundingBox();
  const name = await cuppingPage(page)
    .getByText('Body', { exact: true })
    .boundingBox();
  if (!box || !field || !name) {
    throw new Error('the sheet of values is not laid out');
  }
  expect(box.width).toBeGreaterThanOrEqual(400);
  // Name and stepper share a line.
  expect(
    Math.abs(field.y + field.height / 2 - (name.y + name.height / 2)),
  ).toBeLessThan(20);
});
