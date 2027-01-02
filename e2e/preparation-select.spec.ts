import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { dialogsClosed } from './support/beans';
import { chooseInBrewSelect, openAddBrew, saveBrew } from './support/brew-form';
import {
  brewFilterSheet,
  brewPropertyRow,
  brewPropertySheet,
  openBrewProperty,
} from './support/brew-list';
import {
  createPreparationDataSet,
  openPreparationPage,
  preparationNames,
  PREPARATIONS,
  seededPreparation,
  startAppWith,
} from './support/preparations';
import { readStoredValue } from './support/stored-values';

/**
 * Characterization of choosing a preparation method as it works today: the chooser of the brew
 * form (one current method) and the one of the brew filter (several methods). The brew form
 * lists the methods as the preparation page does and starts with the first; the brew filter sorts
 * them by language.
 */

const methodSelect = (page: Page) =>
  page.getByRole('button', { name: /^Preparation, / });

const chooser = (page: Page) => page.locator('preparation-modal-select');

async function openBrewFormChooser(page: Page): Promise<void> {
  await openAddBrew(page);
  await expect(async () => {
    if (await methodSelect(page).isVisible()) {
      await methodSelect(page).dispatchEvent('click');
    }
    await expect(page.getByRole('radio').first()).toBeVisible({
      timeout: 3000,
    });
  }).toPass();
}

test('the brew form offers the current methods with their last use', async ({
  page,
}) => {
  const data = createPreparationDataSet();
  await startAppWith(page, data);
  await openBrewFormChooser(page);

  await expect(
    page.getByRole('dialog', { name: 'Select preparation' }),
  ).toBeVisible();
  // No archive: the brew form leaves the archived methods out.
  await expect(
    chooser(page).getByRole('button', { name: /^Archive/ }),
  ).toHaveCount(0);
  const radios = chooser(page).getByRole('radio');
  await expect(radios).toHaveCount(3);
  // As the page lists them: used last first.
  for (const [i, name] of [
    'Espresso machine, Last used: yesterday',
    'V60, Last used: 26.02.2026',
    'Äthiopische Jebena, Never used',
  ].entries()) {
    await expect(radios.nth(i)).toHaveAccessibleName(name);
  }
  // The form starts with the first method of the list.
  await expect(
    chooser(page).getByRole('radio', { name: /^Espresso machine/ }),
  ).toBeChecked();

  // Closing keeps the method.
  await chooser(page).getByRole('button', { name: 'Close' }).click();
  await expect(chooser(page)).toHaveCount(0);
  await expect(methodSelect(page)).toHaveAccessibleName(
    `Preparation, ${PREPARATIONS.espresso}`,
  );

  await chooseInBrewSelect(page, 'Preparation', PREPARATIONS.v60);
  await saveBrew(page);
  const brews =
    (await readStoredValue<
      { method_of_preparation: string; config: { uuid: string } }[]
    >(page, 'BREWS')) ?? [];
  const added = brews.find(
    (brew) =>
      !data.BREWS.some((seeded) => seeded.config.uuid === brew.config.uuid),
  );
  expect(added?.method_of_preparation).toBe(
    seededPreparation(data, PREPARATIONS.v60).config.uuid,
  );
});

test('the brew form chooser follows the sort of the page', async ({ page }) => {
  const sorted = { sort_after: 'NAME', sort_order: 'ASCENDING' };
  await startAppWith(
    page,
    createPreparationDataSet({
      preparation_sort: { OPEN: sorted, ARCHIVED: sorted },
    }),
  );
  await openBrewFormChooser(page);

  // By name in the language, as on the page.
  const radios = chooser(page).getByRole('radio');
  await expect(radios).toHaveCount(3);
  for (const [i, name] of [
    PREPARATIONS.jebena,
    PREPARATIONS.espresso,
    PREPARATIONS.v60,
  ].entries()) {
    await expect(radios.nth(i)).toHaveAccessibleName(new RegExp(`^${name}`));
  }
});

test('the brew filter chooses several methods and leaves them sorted by language', async ({
  page,
}) => {
  const data = createPreparationDataSet();
  await startAppWith(page, data);
  await page.getByRole('tab', { name: /^Brews/ }).click();
  await openBrewProperty(page, 'Preparation');
  const methods = brewPropertySheet(page, 'Preparation');

  // By language: the filter has sorted the methods in memory; the archived
  // ones last, under their own head.
  await expect(methods.getByRole('checkbox')).toHaveText([
    PREPARATIONS.jebena,
    PREPARATIONS.espresso,
    PREPARATIONS.v60,
    PREPARATIONS.archived,
  ]);
  await expect(
    methods.getByRole('heading', { name: 'Archived' }),
  ).toBeVisible();
  await methods
    .getByRole('checkbox', { name: new RegExp(`^${PREPARATIONS.v60}`) })
    .click();
  await methods
    .getByRole('checkbox', { name: new RegExp(`^${PREPARATIONS.jebena}`) })
    .click();
  await methods.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(methods).toHaveCount(0);

  // The names follow the list, not the order of the taps.
  // The row is the native button of an Ionic item: its name holds the words.
  await expect(brewPropertyRow(page, 'Preparation')).toHaveAccessibleName(
    `Preparation, ${PREPARATIONS.jebena}, ${PREPARATIONS.v60}`,
  );
  await openBrewProperty(page, 'Preparation');
  await expect(
    methods.getByRole('checkbox', {
      name: new RegExp(`^${PREPARATIONS.v60}`),
    }),
  ).toBeChecked();
  await expect(
    methods.getByRole('checkbox', {
      name: new RegExp(`^${PREPARATIONS.espresso}`),
    }),
  ).not.toBeChecked();
  await methods.getByRole('button', { name: 'Close' }).click();
  await expect(methods).toHaveCount(0);
  await brewFilterSheet(page)
    .getByRole('button', { name: /^Show / })
    .click();
  await dialogsClosed(page);
  await expect
    .poll(async () => {
      const [settings] =
        (await readStoredValue<
          { brew_filter: { OPEN: { method_of_preparation: string[] } } }[]
        >(page, 'SETTINGS')) ?? [];
      return settings.brew_filter.OPEN.method_of_preparation;
    })
    .toEqual([
      seededPreparation(data, PREPARATIONS.jebena).config.uuid,
      seededPreparation(data, PREPARATIONS.v60).config.uuid,
    ]);

  // The page reads the stored methods, used last first.
  await openPreparationPage(page);
  await expect
    .poll(() => preparationNames(page))
    .toEqual([PREPARATIONS.espresso, PREPARATIONS.v60, PREPARATIONS.jebena]);
});
