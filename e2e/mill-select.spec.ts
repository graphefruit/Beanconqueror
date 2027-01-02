import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { BEAN_TEST_NOW, dialogsClosed } from './support/beans';
import { chooseInBrewSelect, openAddBrew, saveBrew } from './support/brew-form';
import {
  brewPropertyRow,
  brewPropertySheet,
  openBrewProperty,
} from './support/brew-list';
import { createMillDataSet, MILLS } from './support/mills';
import { seedDatabase } from './support/seed';
import { readStoredValue } from './support/stored-values';

/**
 * Choosing a grinder: the chooser of the brew form (one current grinder,
 * chosen by its row) and the one of the brew filter (several grinders).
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

test('the brew form offers the current grinders with kind, scale and brews', async ({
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
  // No tabs; the brew form leaves the archived grinders out.
  await expect(chooser.getByRole('tab')).toHaveCount(0);
  // Per grinder its kind (none without a model), scale, brews, last use and last grind size, and
  // a new one at the foot.
  await expect(
    chooser.getByRole('button', { name: 'Add grinder', exact: true }),
  ).toBeVisible();
  const radios = chooser.getByRole('radio');
  await expect(radios).toHaveCount(3);
  for (const [i, name] of [
    /^Electric grinder, Free text, 1 brew, last .+, last /,
    /^Hand grinder, Free text, \d+ brews, last .+, last 14/,
    /^Öl-Mühle, Free text$/,
  ].entries()) {
    await expect(radios.nth(i)).toHaveAccessibleName(name);
  }
  await expect(
    chooser.getByRole('radio', { name: /^Electric grinder/ }),
  ).toBeChecked();

  // Closing keeps the grinder; there is no Choose, a row chooses.
  await expect(chooser.getByRole('button', { name: 'Choose' })).toHaveCount(0);
  await chooser.getByRole('button', { name: 'Close' }).click();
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

test('the brew form chooser offers the grinders of the method first, then all others by use', async ({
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

  const chooser = page.locator('mill-modal-select');
  await expect(chooser.getByRole('heading', { level: 2 })).toHaveText([
    'Last used with this preparation',
    'All',
  ]);
  // The grinder of the last brew first, the one never used last.
  const radios = chooser.getByRole('radio');
  await expect(radios.first()).toHaveAccessibleName(
    new RegExp(`^${MILLS.electric}`),
  );
  await expect(radios.last()).toHaveAccessibleName(
    new RegExp(`^${MILLS.unused}`),
  );
});

test('the brew filter chooses several grinders', async ({ page }) => {
  const data = createMillDataSet();
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, data);
  await page.goto('/');
  await page.getByRole('tab', { name: /^Brews/ }).click();
  await openBrewProperty(page, 'Grinder');
  const chooser = brewPropertySheet(page, 'Grinder');
  // The archived grinders too, under their own head: their brews are filtered as well.
  await expect(chooser.getByRole('checkbox')).toHaveCount(4);
  await expect(
    chooser.getByRole('heading', { name: 'Archived' }),
  ).toBeVisible();
  await expect(chooser.getByRole('checkbox').last()).toHaveAccessibleName(
    new RegExp(`^${MILLS.archived}`),
  );
  await chooser
    .getByRole('checkbox', { name: new RegExp(`^${MILLS.hand}`) })
    .click();
  await chooser
    .getByRole('checkbox', { name: new RegExp(`^${MILLS.electric}`) })
    .click();
  await chooser.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(chooser).toHaveCount(0);

  // The names follow the list, not the order of the taps.
  // The row is the native button of an Ionic item: its name holds the words.
  await expect(brewPropertyRow(page, 'Grinder')).toHaveAccessibleName(
    `Grinder, ${MILLS.electric}, ${MILLS.hand}`,
  );
  await openBrewProperty(page, 'Grinder');
  await expect(
    chooser.getByRole('checkbox', { name: new RegExp(`^${MILLS.hand}`) }),
  ).toBeChecked();
  await expect(
    chooser.getByRole('checkbox', { name: new RegExp(`^${MILLS.unused}`) }),
  ).not.toBeChecked();
  await chooser.getByRole('button', { name: 'Close' }).click();
  await expect(chooser).toHaveCount(0);
  await page.keyboard.press('Escape');
  await dialogsClosed(page);
});
