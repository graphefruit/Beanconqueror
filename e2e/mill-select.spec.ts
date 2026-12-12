import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { BEAN_TEST_NOW, dialogsClosed } from './support/beans';
import { chooseInBrewSelect, openAddBrew, saveBrew } from './support/brew-form';
import { createMillDataSet, MILLS } from './support/mills';
import { seedDatabase } from './support/seed';
import { readStoredValue } from './support/stored-values';

/**
 * Characterization of choosing a grinder as it works today: the chooser of the brew form (one
 * current grinder) and the one of the brew filter (several grinders).
 */

const grinderSelect = (page: Page) =>
  page.getByRole('button', { name: /^Grinder, / });

/** The data set with the archived grinder brought back, so a name sorts after "Ö". */
function allCurrent() {
  const data = createMillDataSet();
  return {
    ...data,
    MILL: data.MILL.map((mill) => ({ ...mill, finished: false })),
  };
}

test('the brew form offers the current grinders with their last use', async ({
  page,
}) => {
  const data = createMillDataSet();
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, data);
  await page.goto('/');
  await openAddBrew(page);
  // The grinder of the last brew is preselected.
  await expect(grinderSelect(page)).toHaveAccessibleName(
    `Grinder, ${MILLS.electric}`,
  );

  await expect(async () => {
    if (await grinderSelect(page).isVisible()) {
      await grinderSelect(page).dispatchEvent('click');
    }
    await expect(page.getByRole('radio').first()).toBeVisible({
      timeout: 3000,
    });
  }).toPass();
  await expect(
    page.getByRole('dialog', { name: 'Select grinder' }),
  ).toBeVisible();
  // Ionic puts the content of a dialog into it through a slot, so it is found by element.
  const chooser = page.locator('mill-modal-select');
  // No archive tab: the brew form leaves the archived grinders out.
  await expect(chooser.getByRole('tab')).toHaveCount(1);
  await expect(chooser.getByRole('tab')).toHaveAccessibleName('Current');
  const radios = chooser.getByRole('radio');
  await expect(radios).toHaveCount(3);
  for (const [i, name] of [
    'Electric grinder Last used: 28.02.2026 Last grind setting: 2.5 @ 800',
    'Hand grinder Last used: 26.02.2026 Last grind setting: 14',
    'Öl-Mühle Last used: - Last grind setting: -',
  ].entries()) {
    await expect(radios.nth(i)).toHaveAccessibleName(name);
  }
  await expect(
    chooser.getByRole('radio', { name: /^Electric grinder/ }),
  ).toBeChecked();

  // Cancel keeps the grinder.
  await chooser.getByRole('button', { name: 'Cancel' }).click();
  await expect(chooser).toHaveCount(0);
  await expect(grinderSelect(page)).toHaveAccessibleName(
    `Grinder, ${MILLS.electric}`,
  );

  await chooseInBrewSelect(page, 'Grinder', MILLS.unused);
  await saveBrew(page);
  const brews =
    (await readStoredValue<{ mill: string; config: { uuid: string } }[]>(
      page,
      'BREWS',
    )) ?? [];
  const added = brews.find(
    (brew) =>
      !data.BREWS.some((seeded) => seeded.config.uuid === brew.config.uuid),
  );
  expect(added?.mill).toBe(
    data.MILL.find((mill) => mill.name === MILLS.unused)!.config.uuid,
  );
});

test('the grind setting follows a change of grinder unless it was typed', async ({
  page,
}) => {
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, createMillDataSet());
  await page.goto('/');
  await openAddBrew(page);
  const grind = page.getByRole('textbox', { name: 'Grind Setting' });

  await chooseInBrewSelect(page, 'Grinder', MILLS.hand);
  await expect(grind).toHaveValue('14');
  await chooseInBrewSelect(page, 'Grinder', MILLS.unused);
  await expect(grind).toHaveValue('');

  await grind.fill('9');
  await chooseInBrewSelect(page, 'Grinder', MILLS.hand);
  await expect(grind).toHaveValue('9');
});

test('the brew form chooser sorts by character code, not by language', async ({
  page,
}) => {
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, allCurrent());
  await page.goto('/');
  await openAddBrew(page);
  await expect(async () => {
    if (await grinderSelect(page).isVisible()) {
      await grinderSelect(page).dispatchEvent('click');
    }
    await expect(page.getByRole('radio').first()).toBeVisible({
      timeout: 3000,
    });
  }).toPass();

  // The grinder page shows "Öl-Mühle" before "Zassenhaus".
  await expect(page.locator('mill-modal-select .choice-label')).toHaveText([
    MILLS.electric,
    MILLS.hand,
    MILLS.archived,
    MILLS.unused,
  ]);
});

test('the brew filter chooses several grinders', async ({ page }) => {
  const data = createMillDataSet();
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, data);
  await page.goto('/');
  await page.getByRole('tab', { name: /^Brews/ }).click();
  await page
    .getByRole('button', { name: 'Filter brews' })
    .filter({ visible: true })
    .click();
  await expect(
    page.locator('ion-select[appentitypicker="mill"]'),
  ).toBeVisible();

  await page.locator('ion-select[appentitypicker="mill"]').click();
  await expect(
    page.getByRole('dialog', { name: 'Select grinders' }),
  ).toBeVisible();
  const chooser = page.locator('mill-modal-select');
  // The filter of the current brews leaves the archived grinders out as well.
  await expect(chooser.getByRole('tab')).toHaveCount(1);
  await expect(chooser.getByRole('tab')).toHaveAccessibleName('Current');
  await expect(chooser.getByRole('checkbox')).toHaveCount(3);
  await chooser
    .getByRole('checkbox', { name: new RegExp(`^${MILLS.hand}`) })
    .click();
  await chooser
    .getByRole('checkbox', { name: new RegExp(`^${MILLS.electric}`) })
    .click();
  await chooser.getByRole('button', { name: 'Choose', exact: true }).click();
  await expect(chooser).toHaveCount(0);

  // The names follow the list, not the order of the taps.
  await expect(
    page.locator('ion-select[appentitypicker="mill"]'),
  ).toContainText(`${MILLS.electric}, ${MILLS.hand}`);
  await page.locator('ion-select[appentitypicker="mill"]').click();
  await expect(
    chooser.getByRole('checkbox', { name: new RegExp(`^${MILLS.hand}`) }),
  ).toBeChecked();
  await expect(
    chooser.getByRole('checkbox', { name: new RegExp(`^${MILLS.unused}`) }),
  ).not.toBeChecked();
  await chooser.getByRole('button', { name: 'Cancel' }).click();
  await expect(chooser).toHaveCount(0);
  await page.keyboard.press('Escape');
  await dialogsClosed(page);
});
