import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { dialogsClosed } from './support/beans';
import { chooseInBrewSelect, openAddBrew, saveBrew } from './support/brew-form';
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
 * form (one current method) and the one of the brew filter (several methods). Both list the
 * methods in the order of the page; the brew filter sorts the methods the app keeps in memory by
 * language, and that order stays until the methods are read again.
 */

const methodSelect = (page: Page) =>
  page.getByRole('button', { name: /^Preparation method, / });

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

async function openBrewFilterChooser(page: Page): Promise<void> {
  await page.getByRole('tab', { name: /^Brews/ }).click();
  await page
    .getByRole('button', { name: 'Filter brews' })
    .filter({ visible: true })
    .click();
  await expect(page.locator('ion-select[preparation-overlay]')).toBeVisible();
  await page.locator('ion-select[preparation-overlay]').click();
  await expect(
    page.getByRole('dialog', { name: 'Select preparation methods' }),
  ).toBeVisible();
}

test('the brew form offers the current methods with their last use', async ({
  page,
}) => {
  const data = createPreparationDataSet();
  await startAppWith(page, data);
  await openBrewFormChooser(page);

  await expect(
    page.getByRole('dialog', { name: 'Select preparation method' }),
  ).toBeVisible();
  // No archive tab: the brew form leaves the archived methods out.
  await expect(chooser(page).getByRole('tab')).toHaveCount(1);
  await expect(chooser(page).getByRole('tab')).toHaveAccessibleName('Current');
  const radios = chooser(page).getByRole('radio');
  await expect(radios).toHaveCount(3);
  // As stored, like the page.
  for (const [i, name] of [
    'V60 Last used: 26.02.2026',
    'Espresso machine Last used: 28.02.2026',
    'Äthiopische Jebena Last used: -',
  ].entries()) {
    await expect(radios.nth(i)).toHaveAccessibleName(name);
  }
  // The form starts with the first method by language.
  await expect(
    chooser(page).getByRole('radio', { name: /^Äthiopische Jebena/ }),
  ).toBeChecked();

  // Cancel keeps the method.
  await chooser(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(chooser(page)).toHaveCount(0);
  await expect(methodSelect(page)).toHaveAccessibleName(
    `Preparation method, ${PREPARATIONS.jebena}`,
  );

  await chooseInBrewSelect(page, 'Preparation method', PREPARATIONS.v60);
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

  // By character code, as on the page: "Ä" comes last.
  await expect(chooser(page).locator('.choice-label')).toHaveText([
    PREPARATIONS.espresso,
    PREPARATIONS.v60,
    PREPARATIONS.jebena,
  ]);
});

test('the brew filter chooses several methods and leaves them sorted by language', async ({
  page,
}) => {
  const data = createPreparationDataSet();
  await startAppWith(page, data);
  await openBrewFilterChooser(page);

  // The filter of the current brews leaves the archived methods out as well.
  await expect(chooser(page).getByRole('tab')).toHaveCount(1);
  // By language: the filter has sorted the methods in memory.
  await expect(chooser(page).locator('.choice-label')).toHaveText([
    PREPARATIONS.jebena,
    PREPARATIONS.espresso,
    PREPARATIONS.v60,
  ]);
  await chooser(page)
    .getByRole('checkbox', { name: new RegExp(`^${PREPARATIONS.v60}`) })
    .click();
  await chooser(page)
    .getByRole('checkbox', { name: new RegExp(`^${PREPARATIONS.jebena}`) })
    .click();
  await chooser(page)
    .getByRole('button', { name: 'Choose', exact: true })
    .click();
  await expect(chooser(page)).toHaveCount(0);

  // The names follow the list, not the order of the taps.
  const field = page.locator('ion-select[preparation-overlay]');
  await expect(field).toContainText(
    `${PREPARATIONS.jebena}, ${PREPARATIONS.v60}`,
  );
  await field.click();
  await expect(
    chooser(page).getByRole('checkbox', {
      name: new RegExp(`^${PREPARATIONS.v60}`),
    }),
  ).toBeChecked();
  await expect(
    chooser(page).getByRole('checkbox', {
      name: new RegExp(`^${PREPARATIONS.espresso}`),
    }),
  ).not.toBeChecked();
  await chooser(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(chooser(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Apply filter' }).click();
  await dialogsClosed(page);
  const [settings] =
    (await readStoredValue<
      { brew_filter: { OPEN: { method_of_preparation: string[] } } }[]
    >(page, 'SETTINGS')) ?? [];
  expect(settings.brew_filter.OPEN.method_of_preparation).toEqual([
    seededPreparation(data, PREPARATIONS.jebena).config.uuid,
    seededPreparation(data, PREPARATIONS.v60).config.uuid,
  ]);

  // Until the methods are read again, the unsorted page shows them by language as well.
  await openPreparationPage(page);
  await expect
    .poll(() => preparationNames(page))
    .toEqual([PREPARATIONS.jebena, PREPARATIONS.espresso, PREPARATIONS.v60]);
  await page.goto('/');
  await openPreparationPage(page);
  await expect
    .poll(() => preparationNames(page))
    .toEqual([PREPARATIONS.v60, PREPARATIONS.espresso, PREPARATIONS.jebena]);
});
