import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import {
  BREW_TEST_START,
  brewAction,
  openAddBrew,
  saveBrew,
  vesselField,
} from './support/brew-form';
import { globalParameters } from './support/brew-methods';
import { startWithFirstBrew, type FirstBrewData } from './support/first-brew';
import { readStoredValue } from './support/stored-values';
import type { SyntheticBrew, SyntheticVessel } from './support/synthetic-data';
import { storedVessel, storedVessels } from './support/vessels';

/**
 * The vessel in the brew form (V5 T13): one field that opens the vessel
 * chooser, the vessels of the method first, a new vessel made and chosen
 * there, an edit there that every brew with the vessel shows, and repeat
 * taking the vessel of the brew.
 */

const created = Math.floor(BREW_TEST_START.getTime() / 1000) - 86_400;

function vessel(index: number, name: string, weight: number): SyntheticVessel {
  return {
    name,
    weight,
    finished: false,
    sort_index: index,
    config: {
      uuid: `vessel-00-4000-8000-${String(index).padStart(12, '0')}`,
      unix_timestamp: created + index,
    },
  };
}

const CARAFE = vessel(0, 'Carafe', 238);
const MUG = vessel(1, 'Mug', 310.5);

/** The first brew with two vessels, the brew made with `of`. */
function withVessels(of: SyntheticVessel, prefill: boolean) {
  return (data: FirstBrewData) => {
    globalParameters(data).vessel = true;
    const settings = data.SETTINGS[0];
    settings.manage_parameters.set_last_coffee_brew = true;
    settings.default_last_coffee_parameters.vessel = prefill;
    data.BREWS[0].vessel = of.config.uuid;
    Object.assign(data, { VESSEL: [CARAFE, MUG] });
  };
}

const chooser = (page: Page) => page.getByRole('dialog', { name: 'Vessel' });

/** "Save" of the vessel form, over the "Save" of the brew form. */
async function saveVessel(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Save', exact: true }).last().click();
}

async function storedBrews(page: Page): Promise<SyntheticBrew[]> {
  return (await readStoredValue<SyntheticBrew[]>(page, 'BREWS')) ?? [];
}

test('the vessel is chosen in its field, the vessels of the method first, and a new one made there', async ({
  page,
}) => {
  await page.clock.install({ time: BREW_TEST_START });
  await startWithFirstBrew(page, BREW_TEST_START, withVessels(CARAFE, true));

  // A new brew takes the vessel used last with its method.
  await openAddBrew(page);
  await expect(vesselField(page)).toHaveAccessibleName(
    'Vessel, Carafe, 238 grams',
  );

  await vesselField(page).click();
  await expect(chooser(page)).toBeVisible();
  const recent = page.getByRole('radiogroup', {
    name: 'Last used with this preparation',
  });
  await expect(
    recent.getByRole('radio', { name: 'Carafe, 238 grams' }),
  ).toBeChecked();
  const all = page.getByRole('radiogroup', { name: 'All' });
  await expect(all.getByRole('radio')).toHaveCount(2);
  await all.getByRole('radio', { name: 'Mug, 310.5 grams' }).click();
  await expect(chooser(page)).toHaveCount(0);
  await expect(vesselField(page)).toHaveAccessibleName(
    'Vessel, Mug, 310.5 grams',
  );
  await expect(vesselField(page)).toBeFocused();

  // "New vessel …" makes one in the form of the profile and chooses it.
  await vesselField(page).click();
  await page.getByRole('button', { name: 'New vessel …' }).click();
  const form = page.getByRole('dialog', { name: 'New vessel' });
  await expect(form).toBeVisible();
  await page
    .getByRole('textbox', { name: 'Name', exact: true, disabled: false })
    .fill('Glass');
  await page
    .getByRole('textbox', {
      name: 'Empty weight (g)',
      exact: true,
      disabled: false,
    })
    .fill('182,5');
  await saveVessel(page);
  await expect(form).toHaveCount(0);
  await expect(chooser(page)).toHaveCount(0);
  await expect(vesselField(page)).toHaveAccessibleName(
    'Vessel, Glass, 182.5 grams',
  );

  await saveBrew(page);
  const glass = await storedVessel(page, 'Glass');
  expect(glass?.weight).toBe(182.5);
  await expect
    .poll(async () => (await storedBrews(page)).map((brew) => brew.vessel))
    .toContain(glass?.config.uuid);
});

test('editing the vessel in a brew applies to every brew with it, and "No vessel" clears it', async ({
  page,
}) => {
  await page.clock.install({ time: BREW_TEST_START });
  await startWithFirstBrew(page, BREW_TEST_START, withVessels(CARAFE, true));

  await brewAction(page, 'Edit');
  await expect(vesselField(page)).toHaveAccessibleName(
    'Vessel, Carafe, 238 grams',
  );
  await vesselField(page).click();
  await page.getByRole('button', { name: 'Edit Carafe' }).click();
  const form = page.getByRole('dialog', { name: 'Edit vessel' });
  await expect(
    page.getByText('Applies to the 1 brew with this vessel.'),
  ).toBeVisible();
  await page
    .getByRole('textbox', { name: 'Name', exact: true, disabled: false })
    .fill('Hario jug');
  await saveVessel(page);
  await expect(form).toHaveCount(0);
  await expect(vesselField(page)).toHaveAccessibleName(
    'Vessel, Hario jug, 238 grams',
  );
  await expect
    .poll(async () => (await storedVessel(page, 'Hario jug'))?.weight)
    .toBe(238);
  // The brew still points at the same vessel.
  expect((await storedBrews(page))[0].vessel).toBe(CARAFE.config.uuid);

  await vesselField(page).click();
  await page.getByRole('radio', { name: 'No vessel' }).click();
  await expect(vesselField(page)).toHaveAccessibleName('Vessel, No vessel');
  await saveBrew(page);
  await expect.poll(async () => (await storedBrews(page))[0].vessel).toBe('');
  expect(await storedVessels(page)).toHaveLength(2);
});

test('repeating a brew takes its vessel', async ({ page }) => {
  await page.clock.install({ time: BREW_TEST_START });
  await startWithFirstBrew(page, BREW_TEST_START, withVessels(MUG, false));

  // Without presetting the vessel, a new brew has none.
  await openAddBrew(page);
  await expect(vesselField(page)).toHaveAccessibleName('Vessel, No vessel');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await brewAction(page, 'Repeat');
  await expect(vesselField(page)).toHaveAccessibleName(
    'Vessel, Mug, 310.5 grams',
  );
});
