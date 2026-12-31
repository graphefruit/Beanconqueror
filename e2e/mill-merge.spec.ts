import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import {
  archiveRow,
  millAction,
  millCardButton,
  millDetailPage,
  millField,
  MILLS,
  openMillPage,
  startWithMills,
  storedMill,
} from './support/mills';
import { readStoredValue } from './support/stored-values';
import { toast } from './support/toast';

/**
 * "Merge grinders": a grinder that is another one with other burrs becomes
 * its burrs, by role and name only, and is listed nowhere then; "Split off
 * burrs" at the grinder it went to brings it back.
 * No brew is lost on the way, and each one ends where it started.
 */

interface StoredBrew {
  config: { uuid: string };
  mill: string;
  mill_burr?: string;
}

async function placedBrews(page: Page): Promise<string[][]> {
  return ((await readStoredValue<StoredBrew[]>(page, 'BREWS')) ?? [])
    .map((brew) => [brew.config.uuid, brew.mill, brew.mill_burr ?? ''])
    .sort();
}

function question(page: Page, step: number): ReturnType<Page['getByRole']> {
  return page.getByRole('heading', { name: new RegExp(`^Step ${step} of 3`) });
}

test('merging a grinder as burrs and splitting it off again keeps every brew', async ({
  page,
}) => {
  test.slow();
  await startWithMills(page);
  const before = await placedBrews(page);
  const hand = (await storedMill(page, MILLS.hand))!.config.uuid;
  const electric = (await storedMill(page, MILLS.electric))!.config.uuid;

  // Merging starts in the menu of a grinder, the head of the list has no
  // "…".
  await expect(
    page.getByRole('button', { name: 'More actions for Grinders' }),
  ).toHaveCount(0);
  await millAction(page, MILLS.hand, 'Merge grinders');

  // Each step says where it is and takes the focus.
  // The grinder whose menu it was is the main grinder already.
  await expect(question(page, 1)).toBeFocused();
  await expect(
    page.getByRole('radio', { name: new RegExp(`^${MILLS.hand}`) }),
  ).toBeChecked();
  await page.getByRole('button', { name: 'Next' }).click();

  await expect(question(page, 2)).toBeFocused();
  await expect(
    millField(page, `Name for the 5 brews so far of “${MILLS.hand}”`),
  ).toHaveValue('Original');
  await page
    .getByRole('checkbox', { name: new RegExp(`^${MILLS.electric}`) })
    .click();
  await expect(millField(page, 'Name of the burrs')).toHaveValue(
    MILLS.electric,
  );
  await millField(page, 'Name of the burrs').fill('SSP');
  await page.getByRole('button', { name: 'Next' }).click();

  await expect(question(page, 3)).toBeFocused();
  await expect(
    page.getByText(
      `The 1 brew of “${MILLS.electric}” then belongs to “${MILLS.hand}”.`,
    ),
  ).toBeVisible();
  await expect(page.getByText('“Original” stay installed.')).toBeVisible();
  await page.getByRole('button', { name: 'Back up and merge' }).click();

  await expect(
    toast(page, `Merged: “${MILLS.hand}” has 2 burrs.`),
  ).toBeVisible();
  await expect(
    millDetailPage(page).getByRole('heading', { level: 2, name: MILLS.hand }),
  ).toBeVisible();

  // Nothing is lost: the brew of the merged grinder names it as burrs.
  const merged = await placedBrews(page);
  expect(merged).toHaveLength(before.length);
  expect(merged).toEqual(
    before.map(([uuid, mill]) =>
      mill === electric ? [uuid, hand, electric] : [uuid, mill, ''],
    ),
  );
  expect((await storedMill(page, MILLS.electric))!.finished).toBe(true);

  // The merged grinder stays stored as the way back, but is listed nowhere:
  // the archive holds only the grinder archived before.
  await openMillPage(page);
  await expect(archiveRow(page)).toHaveAccessibleName('Archive, 1 grinder');
  await archiveRow(page).click();
  await expect(millCardButton(page, MILLS.archived)).toBeVisible();
  await expect(millCardButton(page, MILLS.electric)).toHaveCount(0);

  // Splitting the burrs off at the main grinder brings it back.
  await openMillPage(page);
  await millAction(page, MILLS.hand, 'Split off burrs');
  await page.getByRole('button', { name: 'Back up and split off' }).click();
  await expect(
    toast(page, `Split off: the brews belong to “${MILLS.electric}”.`),
  ).toBeVisible();

  expect(await placedBrews(page)).toEqual(before);
  expect((await storedMill(page, MILLS.electric))!.finished).toBe(false);
  await openMillPage(page);
  await expect(millCardButton(page, MILLS.electric)).toBeVisible();
});
