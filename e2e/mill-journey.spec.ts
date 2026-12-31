import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { expectNoAxeViolations } from './support/axe';
import { dialogsClosed } from './support/beans';
import {
  chooseInBrewSelect,
  openAddBrew,
  saveBrew,
  showBrewsTab,
} from './support/brew-form';
import {
  millAction,
  millBarAction,
  millField,
  openMillPage,
  startWithMills,
  storedMill,
} from './support/mills';
import { readStoredValue } from './support/stored-values';
import { liveAnnouncer, toast, toastButton } from './support/toast';

/**
 * One grinder from start to end, by role and name only: added from its model,
 * brewed with, given a second set of burrs, brewed with each burrs and their
 * own grind size, and deleted with its brews and brought back with Undo.
 */

const C40 = 'Comandante C40 MK4';

interface StoredBrew {
  mill: string;
  mill_burr?: string;
  grind_size: string;
  config: { uuid: string };
}

/** When each set of burrs of the grinder was installed, 0 for never. */
async function installedTimes(page: Page): Promise<number[]> {
  const mill = (await storedMill(page, C40)) as unknown as {
    burrs: { installed_at?: number }[];
  };
  return mill.burrs.map((burr) => burr.installed_at ?? 0);
}

async function brewWith(
  page: Page,
  grinder: string,
  heard: string | RegExp,
  grind: string,
): Promise<void> {
  await showBrewsTab(page);
  await openAddBrew(page);
  await chooseInBrewSelect(page, 'Grinder', grinder);
  await expect(liveAnnouncer(page)).toHaveText(heard);
  const field = page.getByRole('textbox', { name: 'Grind Setting' });
  await field.fill(grind);
  await saveBrew(page);
}

test('a grinder from its model to new burrs, brews with each, and deleting with Undo', async ({
  page,
}) => {
  test.slow();
  await startWithMills(page);

  // Added from the model search; the model brings its scale.
  await page.getByRole('button', { name: 'Add grinder' }).click();
  await page.getByRole('button', { name: 'Model, Other grinder' }).click();
  await page
    .getByRole('searchbox', { name: 'Search model' })
    .fill('comandante');
  await page
    .getByRole('radio', { name: new RegExp(`^${C40}`) })
    .first()
    .click();
  await expect(millField(page, 'Name')).toHaveValue(C40);
  await expect(
    page.getByRole('radio', { name: 'Clicks', exact: true }),
  ).toBeChecked();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(toast(page, 'Grinder added successfully')).toBeVisible();
  await dialogsClosed(page);

  // The first brew finds no grind size of this grinder yet.
  await brewWith(
    page,
    C40,
    `${C40}. No grind size with this grinder yet`,
    '24',
  );

  // A second set of burrs: the brews so far keep the first one.
  await openMillPage(page);
  await millBarAction(page, C40, 'Edit');
  await page.getByRole('button', { name: /^More fields/ }).click();
  await page.getByRole('button', { name: 'Add burrs' }).click();
  await expect(millField(page, 'Name for the brews so far')).toHaveValue(
    'Original',
  );
  await page
    .getByRole('listitem')
    .filter({ has: page.getByRole('button', { name: /^unnamed, / }) })
    .getByRole('textbox', { name: 'Name', exact: true })
    .fill('Red Clix');
  await expect(page.getByText('“Original” stay installed.')).toBeVisible();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(toast(page, 'Grinder has been edited')).toBeVisible();
  await dialogsClosed(page);

  // Each burrs prefills only from its own brews.
  await brewWith(
    page,
    `${C40} – Original`,
    new RegExp(
      `^${C40}, Original\\. Grind size prefilled: 24, last with this (bean|grinder)$`,
    ),
    '25',
  );
  await brewWith(
    page,
    `${C40} – Red Clix`,
    `${C40}, Red Clix. No grind size with this grinder yet`,
    '48',
  );

  const grinder = (await storedMill(page, C40)) as unknown as {
    config: { uuid: string };
    burrs: { name: string; config: { uuid: string } }[];
  };
  const redClix = grinder.burrs.find((burr) => burr.name === 'Red Clix')!;
  const own = ((await readStoredValue<StoredBrew[]>(page, 'BREWS')) ?? [])
    .filter((brew) => brew.mill === grinder.config.uuid)
    .map((brew) => [brew.grind_size, brew.mill_burr ?? ''])
    .sort();
  expect(own).toEqual([
    ['24', ''],
    // The base burrs are the grinder's own; a brew names no burrs for them.
    ['25', ''],
    ['48', redClix.config.uuid],
  ]);

  // Brewing with other burrs does not install them; only the user does, with Undo.
  await openMillPage(page);
  await millAction(page, C40, 'Change burrs');
  await expect(page.getByRole('radio', { name: 'Original' })).toBeChecked();
  await expectNoAxeViolations(page);
  await page.getByRole('radio', { name: 'Red Clix' }).click();
  const installed = '“Red Clix” are installed now';
  await expect(toast(page, installed)).toBeVisible();
  await expect
    .poll(async () => (await installedTimes(page)).map(Boolean))
    .toEqual([false, true]);
  await toastButton(page, installed, 'Undo').click();
  await expect
    .poll(async () => {
      const [original, redClixAt] = await installedTimes(page);
      return original > redClixAt;
    })
    .toBe(true);
  await dialogsClosed(page);

  // Deleting asks because of the brews, backs up, and Undo keeps everything.
  await openMillPage(page);
  await millAction(page, C40, 'Delete');
  await expect(
    page.getByRole('dialog', { name: 'Used in 3 brews' }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Delete grinder and 3 brews' })
    .click();
  await expect(toast(page, `“${C40}” deleted`)).toBeVisible();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(
    page.getByRole('button', { name: new RegExp(`^${C40} ?, `) }),
  ).toBeVisible();
  expect(await storedMill(page, C40)).toBeDefined();
  expect(
    ((await readStoredValue<StoredBrew[]>(page, 'BREWS')) ?? []).filter(
      (brew) => brew.mill === grinder.config.uuid,
    ),
  ).toHaveLength(3);
});
