import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { BEANS } from './support/bean-data';
import {
  beanAction,
  beanField,
  findBean,
  openAddBean,
  saveBean,
  sharesPieces,
  startWithBeans,
  storedBean,
  suggestionField,
} from './support/beans';

/**
 * Blends on the bean page: a blend lists its origins with their shares, a
 * new origin takes the share still missing, and turning a blend into a
 * single origin asks before it drops origins.
 */

/** Chooses the mix of the bean in the segment "Blend" of the origin. */
async function chooseMix(
  page: Page,
  option: 'Single Origin' | 'Blend',
): Promise<void> {
  const mix = page.getByRole('radiogroup', { name: 'Blend' });
  await mix.getByRole('radio', { name: option, exact: true }).click();
}

async function storedVarieties(page: Page, name: string) {
  const bean = await storedBean(page, name);
  return bean.bean_information.map((variety) => [
    variety.country ?? '',
    variety.percentage ?? 0,
  ]);
}

async function editBean(page: Page, name: string): Promise<void> {
  await findBean(page, name);
  await beanAction(page, name, 'Edit');
  await expect(beanField(page, /^Name/)).toHaveValue(name);
}

test('origins added to a blend on the bean page are stored with their shares', async ({
  page,
}) => {
  await startWithBeans(page);
  await openAddBean(page);
  await beanField(page, /^Name/).fill('Hausmischung');
  await chooseMix(page, 'Blend');

  await suggestionField(page, 'Country').fill('Kenya');
  await beanField(page, /^Percentage/).fill('60');
  await page.getByRole('button', { name: 'Add another origin' }).click();
  await expect(
    page.getByRole('button', { name: /^Origin 2/, expanded: true }),
  ).toBeVisible();
  // The new origin is open alone and takes the share still missing.
  await expect(beanField(page, /^Percentage/)).toHaveValue('40');
  await suggestionField(page, 'Country').fill('Peru');
  await expect(sharesPieces(page)).toHaveText(['Shares 100 %']);
  await saveBean(page);

  expect(await storedVarieties(page, 'Hausmischung')).toEqual([
    ['Kenya', 60],
    ['Peru', 40],
  ]);
  expect((await storedBean(page, 'Hausmischung')).beanMix).toBe('BLEND');
});

test('a blend keeps all origins when it is saved unchanged', async ({
  page,
}) => {
  await startWithBeans(page);
  await editBean(page, BEANS.blend);

  await expect(
    page.getByRole('button', { name: /^Origin \d|^\d+ %/ }),
  ).toHaveCount(3);
  await saveBean(page);

  expect(await storedVarieties(page, BEANS.blend)).toEqual([
    ['Ethiopia', 50],
    ['Brazil', 30],
    ['Colombia', 20],
  ]);
});

test('a blend turned into a single origin bean keeps its first origin once that is confirmed', async ({
  page,
}) => {
  await startWithBeans(page);
  await editBean(page, BEANS.blend);

  await chooseMix(page, 'Single Origin');
  await expect(
    page.getByRole('alertdialog', { name: /^Remove 2 origins\?/ }),
  ).toBeVisible();
  // Slotted into the dialog, so found on the page.
  await expect(page.getByText(/^Brazil\s+Colombia$/)).toBeVisible();
  await page.getByRole('button', { name: 'Remove origin' }).click();
  // One origin is no list any more.
  await expect(page.getByRole('button', { name: /^Origin 1/ })).toHaveCount(0);
  await expect(suggestionField(page, 'Country')).toHaveCount(1);
  await expect(suggestionField(page, 'Country')).toHaveValue('Ethiopia');
  await saveBean(page);

  // The percentage of the blend stays with it.
  expect(await storedVarieties(page, BEANS.blend)).toEqual([['Ethiopia', 50]]);
  expect((await storedBean(page, BEANS.blend)).beanMix).toBe('SINGLE_ORIGIN');
});
