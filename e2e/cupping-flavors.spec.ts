import { expect, test } from './fixtures';
import { dialogsClosed } from './support/beans';
import {
  cuppingTab,
  flavorPicker,
  openBrewCupping,
  openFlavorPicker,
  SEEDED_FLAVOR,
  startForCupping,
  storedBeanCupping,
  storedBrewCupping,
} from './support/cupping';
import { toast } from './support/toast';

/**
 * Characterization of the aroma tab of the tasting dialog and its aroma picker as they work
 * today: which aromas a brew shows, how the picker takes, drops and searches them, and what
 * "Save" stores. The cupping values are in cupping-radar.spec.ts.
 */

const NO_FLAVOR = { predefined_flavors: {}, custom_flavors: [] };

test('the tasting dialog opens on the stored aromas of the brew', async ({
  page,
}) => {
  await startForCupping(page, { brew: { cupped_flavor: SEEDED_FLAVOR } });
  await openBrewCupping(page);

  const dialog = page.locator('brew-cupping');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Tasting' }),
  ).toBeVisible();
  await expect(cuppingTab(page, 'Aroma')).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(cuppingTab(page, 'Systematic cupping')).toHaveAttribute(
    'aria-selected',
    'false',
  );
  await expect(dialog.getByRole('heading', { level: 2 })).toHaveText([
    'Individual aroma',
    'Common aromas',
  ]);
  await expect(dialog.locator('ion-card ion-label')).toHaveText([
    'Hibiscus',
    // Sorted by their number as text: 11 before 4.
    'Green apple',
    'Lime',
  ]);
  for (const aroma of ['Hibiscus', 'Green apple', 'Lime']) {
    await expect(
      dialog.getByRole('button', { name: `Remove aroma: ${aroma}` }),
    ).toBeVisible();
  }
});

test('aromas taken and dropped in the picker are saved with the brew', async ({
  page,
}) => {
  await startForCupping(page, { brew: { cupped_flavor: SEEDED_FLAVOR } });
  const before = await storedBrewCupping(page);
  await openBrewCupping(page);
  await openFlavorPicker(page);

  const picker = flavorPicker(page);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Aromas / Flavors' }),
  ).toBeVisible();
  // The picker starts with the aromas of the brew.
  await expect(
    picker.getByRole('button', { name: 'Remove aroma: Hibiscus' }),
  ).toBeVisible();
  await expect(
    picker.getByRole('checkbox', { name: 'Lime', exact: true }),
  ).toBeChecked();
  await expect(
    picker.getByRole('checkbox', { name: 'Green apple', exact: true }),
  ).toBeChecked();
  await expect(
    picker.getByRole('checkbox', { name: 'Grapefruit', exact: true }),
  ).not.toBeChecked();

  await picker.getByRole('checkbox', { name: 'Lime', exact: true }).click();
  await picker
    .getByRole('checkbox', { name: 'Grapefruit', exact: true })
    .click();
  const ownAroma = picker.getByRole('textbox', {
    name: 'Individual aroma',
    disabled: false,
  });
  await ownAroma.fill('Rose');
  await ownAroma.press('Enter');
  await expect(ownAroma).toHaveValue('');
  await expect(
    picker.getByRole('button', { name: 'Remove aroma: Rose' }),
  ).toBeVisible();
  await ownAroma.fill('Cocoa');
  await picker.getByRole('button', { name: 'Add aroma' }).click();
  await picker.getByRole('button', { name: 'Remove aroma: Cocoa' }).click();
  await expect(
    picker.getByRole('button', { name: 'Remove aroma: Cocoa' }),
  ).toHaveCount(0);
  // An aroma typed but not added is taken as well when the picker is saved.
  await ownAroma.fill('Jasmine');
  await picker.getByRole('button', { name: 'Save' }).click();
  await expect(picker).toHaveCount(0);

  const dialog = page.locator('brew-cupping');
  await expect(dialog.locator('ion-card ion-label')).toHaveText([
    'Hibiscus',
    'Rose',
    'Jasmine',
    'Green apple',
    'Grapefruit',
  ]);
  // Nothing is stored before the tasting dialog is saved.
  expect(await storedBrewCupping(page)).toEqual(before);

  await page.getByRole('button', { name: 'Save' }).click();
  await expect(toast(page, 'Brew has been edited')).toBeVisible();
  await dialogsClosed(page);
  expect(await storedBrewCupping(page)).toEqual({
    ...before,
    cupped_flavor: {
      // An aroma taken off in the picker is left out, not stored as false.
      predefined_flavors: { '5': true, '11': true },
      custom_flavors: ['Hibiscus', 'Rose', 'Jasmine'],
    },
  });
  // The bean keeps its own aromas.
  expect((await storedBeanCupping(page)).cupped_flavor).toEqual(NO_FLAVOR);
});

test('cancelling the picker keeps the aromas, removing them in the dialog drops them', async ({
  page,
}) => {
  await startForCupping(page, { brew: { cupped_flavor: SEEDED_FLAVOR } });
  const before = await storedBrewCupping(page);
  await openBrewCupping(page);
  await openFlavorPicker(page);
  const picker = flavorPicker(page);
  await picker.getByRole('checkbox', { name: 'Lime', exact: true }).click();
  await picker.getByRole('textbox', { name: 'Individual aroma' }).fill('Smoke');
  await picker.getByRole('button', { name: 'Cancel' }).click();
  await expect(picker).toHaveCount(0);

  const dialog = page.locator('brew-cupping');
  await expect(dialog.locator('ion-card ion-label')).toHaveText([
    'Hibiscus',
    'Green apple',
    'Lime',
  ]);

  // Removed from the keyboard: the trash icons are buttons.
  await dialog
    .getByRole('button', { name: 'Remove aroma: Hibiscus' })
    .press('Enter');
  await dialog.getByRole('button', { name: 'Remove aroma: Lime' }).click();
  await expect(dialog.locator('ion-card ion-label')).toHaveText([
    'Green apple',
  ]);

  await page.getByRole('button', { name: 'Save' }).click();
  await dialogsClosed(page);
  expect(await storedBrewCupping(page)).toEqual({
    ...before,
    cupped_flavor: { predefined_flavors: { '11': true }, custom_flavors: [] },
  });
});

test('the picker searches the common aromas by their name and its group', async ({
  page,
}) => {
  await startForCupping(page);
  await openBrewCupping(page);
  await openFlavorPicker(page);
  const picker = flavorPicker(page);
  const search = picker.getByRole('searchbox', { name: 'Search flavors' });

  await search.fill('APPLE');
  // A match keeps the groups it belongs to on screen.
  await expect(
    picker.getByRole('checkbox', { name: 'Lime', exact: true }),
  ).toHaveCount(0);
  for (const aroma of ['Fruit', 'Apple/pear', 'Green apple', 'Red apple']) {
    await expect(
      picker.getByRole('checkbox', { name: aroma, exact: true }),
    ).toBeVisible();
  }
  // A group that matches by its own name shows without its aromas.
  await search.fill('Citrus');
  await expect(
    picker.getByRole('checkbox', { name: 'Citrus', exact: true }),
  ).toBeVisible();
  await expect(
    picker.getByRole('checkbox', { name: 'Lime', exact: true }),
  ).toHaveCount(0);

  await search.fill('');
  await expect(
    picker.getByRole('checkbox', { name: 'Lime', exact: true }),
  ).toBeVisible();
});

test('a brew that was never tasted shows no aromas and stores none on save', async ({
  page,
}) => {
  await startForCupping(page);
  const before = await storedBrewCupping(page);
  await openBrewCupping(page);
  await expect(page.locator('brew-cupping ion-card ion-label')).toHaveCount(0);

  await page.getByRole('button', { name: 'Save' }).click();
  await expect(toast(page, 'Brew has been edited')).toBeVisible();
  await dialogsClosed(page);
  expect(await storedBrewCupping(page)).toEqual(before);
});
