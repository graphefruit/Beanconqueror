import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { BEANS } from '../support/bean-data';
import { beanField, findBean, startWithBeans } from '../support/beans';

/**
 * The photo field of the forms, for `pnpm e2e:screens` (see playwright.screens.config.ts). The
 * bean carries an image of the app instead of a photo file, as in bean-photo.spec.ts. The photo
 * gallery of the AI import only opens on a device.
 */

const shot = (page: Page, name: string) =>
  expect(page).toHaveScreenshot(`${name}.png`);

test('photo field of the bean form', async ({ page, baseURL }) => {
  await startWithBeans(page, {
    photoUrl: `${baseURL}/assets/img/water-presets/empirical-water-spring.png`,
  });
  const card = await findBean(page, BEANS.blend);
  await card.getByRole('button', { name: /^More actions for / }).click();
  await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
  await expect(beanField(page, /^Name/)).toHaveValue(BEANS.blend);

  const photos = page.getByRole('group', { name: 'Photos, 1' });
  await expect(photos.getByRole('img', { includeHidden: true })).toBeVisible();
  await photos.scrollIntoViewIfNeeded();
  await shot(page, 'bean-form-with-photo');
});

test('photo field of a new bean', async ({ page }) => {
  await startWithBeans(page);
  await page.getByRole('button', { name: 'Add bean' }).click();
  // A new bean has its photos in "More fields".
  await page.getByRole('button', { name: /^More fields/ }).click();
  const addPhoto = page.getByRole('button', { name: 'Add Photo' });
  await addPhoto.scrollIntoViewIfNeeded();
  await expect(addPhoto).toBeVisible();
  await shot(page, 'bean-form-without-photo');
});
