import type { CameraPlugin } from '@capacitor/camera';
import type { FilePickerPlugin } from '@capawesome/capacitor-file-picker';
import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { axe, settle } from './support/axe';
import { BEANS } from './support/bean-data';
import {
  beanAction,
  beanField,
  closeBeanPage,
  dialogsClosed,
  findBean,
  openMoreFields,
  saveBean,
  startWithBeans,
  storedBean,
  storedBeans,
} from './support/beans';
import { answerDiscardQuestion } from './support/discard';
import { startWithSkippedFirstRun } from './support/first-run';
import { NativeError } from './support/native';
import {
  galleryPhoto,
  photoGallery,
  startWithBeanPhotos,
} from './support/overlays';
import { dialogTitled } from './support/preparations';
import { toast } from './support/toast';

test('a user is told when the camera refuses to take a bean photo', async ({
  page,
  native,
}) => {
  // Message the Android Camera plugin rejects with when the permission is denied.
  await native.mockCapacitor<CameraPlugin>('Camera', {
    getPhoto: () => {
      throw new NativeError('User denied access to camera');
    },
  });
  await startWithSkippedFirstRun(page);

  await page.getByRole('tab', { name: 'Beans' }).click();
  await page.getByRole('button', { name: 'Add bean' }).click();
  // A new bean has its photos in "More fields".
  await openMoreFields(page);
  await page.getByRole('button', { name: 'Add Photo' }).click();
  await page.getByRole('menuitem', { name: 'Take photo' }).click();

  // A sheet with the way to allow it, instead of an error.
  const denied = dialogTitled(page, 'No access to camera and photos');
  await expect(
    denied.getByText(
      'BeanConqueror is not allowed to use the camera or your photos. You can allow access in the settings of your device.',
    ),
  ).toBeVisible();
  await expect(page.getByText('An error occurred')).toHaveCount(0);
  // The technical cause is for the log only.
  await expect(page.getByText(/User denied access to camera/)).toHaveCount(0);
  await denied.getByRole('button', { name: 'Ok', exact: true }).click();
  await expect(denied).toHaveCount(0);
  expect(await native.calls()).toContainEqual({
    plugin: 'Camera',
    method: 'getPhoto',
    mocked: true,
  });
});

test('closing the camera without a photo shows no error', async ({
  page,
  native,
}) => {
  // Message the Camera plugin rejects with on iOS and Android then.
  await native.mockCapacitor<CameraPlugin>('Camera', {
    getPhoto: () => {
      throw new NativeError('User cancelled photos app');
    },
  });
  await startWithSkippedFirstRun(page);

  await page.getByRole('tab', { name: 'Beans' }).click();
  await page.getByRole('button', { name: 'Add bean' }).click();
  // A new bean has its photos in "More fields".
  await openMoreFields(page);
  await page.getByRole('button', { name: 'Add Photo' }).click();
  await page.getByRole('menuitem', { name: 'Take photo' }).click();
  await expect
    .poll(() => native.calls())
    .toContainEqual({ plugin: 'Camera', method: 'getPhoto', mocked: true });
  // Open the choice again: an error shown for the closed camera is up by then.
  await page.getByRole('button', { name: 'Add Photo' }).click();

  await expect(
    page.getByRole('menuitem', { name: 'Take photo' }),
  ).toBeVisible();
  await expect(page.getByText('An error occurred')).toHaveCount(0);
  await expect(page.getByText('The photo could not be added.')).toHaveCount(0);
});

test('closing the photo picker without a photo shows no error', async ({
  page,
  native,
}) => {
  // Message the FilePicker plugin rejects with on iOS, Android and the web then.
  await native.mockCapacitor<FilePickerPlugin>('FilePicker', {
    pickFiles: () => {
      throw new NativeError('pickFiles canceled.');
    },
  });
  await startWithSkippedFirstRun(page);

  await page.getByRole('tab', { name: 'Beans' }).click();
  await page.getByRole('button', { name: 'Add bean' }).click();
  // A new bean has its photos in "More fields".
  await openMoreFields(page);
  await page.getByRole('button', { name: 'Add Photo' }).click();
  await page.getByRole('menuitem', { name: 'Choose', exact: true }).click();
  await expect
    .poll(() => native.calls())
    .toContainEqual({
      plugin: 'FilePicker',
      method: 'pickFiles',
      mocked: true,
    });
  // Open the choice again: an error shown for the closed picker is up by then.
  await page.getByRole('button', { name: 'Add Photo' }).click();

  await expect(
    page.getByRole('menuitem', { name: 'Choose', exact: true }),
  ).toBeVisible();
  await expect(page.getByText('An error occurred')).toHaveCount(0);
  await expect(page.getByText('The photo could not be added.')).toHaveCount(0);
});

test('a user is told when the photo picker fails', async ({ page, native }) => {
  await native.mockCapacitor<FilePickerPlugin>('FilePicker', {
    pickFiles: () => {
      throw new NativeError('Failed to open the photo library');
    },
  });
  await startWithSkippedFirstRun(page);

  await page.getByRole('tab', { name: 'Beans' }).click();
  await page.getByRole('button', { name: 'Add bean' }).click();
  // A new bean has its photos in "More fields".
  await openMoreFields(page);
  await page.getByRole('button', { name: 'Add Photo' }).click();
  await page.getByRole('menuitem', { name: 'Choose', exact: true }).click();

  await expect(page.getByText('An error occurred')).toBeVisible();
  await expect(page.getByText('The photo could not be added.')).toBeVisible();
  // The technical cause is for the log only.
  await expect(page.getByText(/Failed to open/)).toHaveCount(0);
});

/**
 * The tests below characterize how photos of a stored bean are shown and
 * removed today. The web build cannot read or delete photo files, so the
 * bean carries the address of an image of the app instead of a file path
 * (see `photoUrl` in `support/bean-data.ts`). Taking or choosing a photo,
 * and what happens to the files, cannot be reached in the browser; that the
 * file of a removed photo is only deleted after the save is covered by the
 * unit tests of `photo-add` and `UIImage`.
 */
test.describe('a bean with a photo', () => {
  /** Shows the bean with the photo as the only card and returns the card. */
  async function startWithPhoto(page: Page, baseURL: string | undefined) {
    // The compact view, as delivered, has no picture.
    await page.addInitScript(() =>
      localStorage.setItem('CARD_LEVEL_BEANS', 'standard'),
    );
    const data = await startWithBeans(page, {
      photoUrl: `${baseURL}/assets/img/water-presets/empirical-water-spring.png`,
    });
    return { card: await findBean(page, BEANS.blend), data };
  }

  async function editBean(page: Page): Promise<void> {
    await beanAction(page, BEANS.blend, 'Edit');
    await expect(beanField(page, /^Name/)).toHaveValue(BEANS.blend);
  }

  /** Opens a photo of the form in full, where it can be deleted or made the cover photo. */
  async function openFormPhoto(page: Page, name: string): Promise<void> {
    await page.getByRole('button', { name, exact: true }).click();
    await expect(
      page.getByRole('button', { name: 'Delete photo' }),
    ).toBeVisible();
  }

  async function deletePhotoInForm(page: Page): Promise<void> {
    await editBean(page);
    await expect(page.getByRole('group', { name: 'Photos, 1' })).toBeVisible();
    await openFormPhoto(page, 'Photo 1 of 1, cover photo, open');
    await page.getByRole('button', { name: 'Delete photo' }).click();
    // Only the form loses the photo here; the file is left to the save.
    await expect(toast(page, 'Photo removed')).toBeVisible();
    await expect(
      page.getByRole('group', { name: 'Photos, none yet' }),
    ).toBeVisible();
  }

  test('its first photo is shown on the card and opens the gallery', async ({
    page,
    baseURL,
  }) => {
    const { card } = await startWithPhoto(page, baseURL);

    // The picture of the card is part of its button: only shown.
    const thumbnail = card.locator('async-image');
    await expect(
      thumbnail.getByRole('img', { includeHidden: true }),
    ).toBeVisible();
    // The gallery opens from the sheet "More actions", named after the bean.
    await beanAction(page, BEANS.blend, 'Photo Gallery');
    const gallery = photoGallery(page, BEANS.blend);
    await expect(
      gallery.getByRole('heading', { name: BEANS.blend, exact: true }),
    ).toBeFocused();
    await expect(galleryPhoto(gallery, BEANS.blend, 1, 1)).toBeVisible();
    // One photo: no way to the next one.
    await expect(
      gallery.getByRole('button', { name: 'Next photo' }),
    ).toHaveCount(0);
  });

  test('the gallery goes through the photos of the bean without swiping and closes with ×', async ({
    page,
    baseURL,
  }) => {
    const photos = [
      'water-presets/empirical-water-spring',
      'water-presets/empirical-water-glacial',
    ].map((_name) => `${baseURL}/assets/img/${_name}.png`);
    const { data } = await startWithBeanPhotos(page, photos);

    await beanAction(page, BEANS.blend, 'Photo Gallery');
    const gallery = photoGallery(page, BEANS.blend);
    const position = (index: number) =>
      gallery.getByText(`Photo ${index} of 2`, { exact: true });
    await expect(position(1)).toBeVisible();
    await expect(
      galleryPhoto(gallery, BEANS.blend, 1, 2).getByRole('img', {
        includeHidden: true,
      }),
    ).toHaveAttribute('src', photos[0]);

    // Without swiping: "Next photo", then the arrow keys.
    const next = gallery.getByRole('button', { name: 'Next photo' });
    await next.click();
    await expect(position(2)).toBeVisible();
    await expect(
      galleryPhoto(gallery, BEANS.blend, 2, 2).getByRole('img', {
        includeHidden: true,
      }),
    ).toHaveAttribute('src', photos[1]);
    await expect(next).toHaveAttribute('aria-disabled', 'true');
    await expect(next).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(position(1)).toBeVisible();

    await gallery.getByRole('button', { name: 'Close', exact: true }).click();
    await dialogsClosed(page);
    expect(await storedBeans(page)).toEqual(data.BEANS);
  });

  test('a photo deleted in the form stays on the bean when the form is cancelled', async ({
    page,
    baseURL,
  }) => {
    const { card, data } = await startWithPhoto(page, baseURL);

    await deletePhotoInForm(page);
    await closeBeanPage(page);
    await answerDiscardQuestion(page, 'Discard');
    await dialogsClosed(page);

    expect(await storedBeans(page)).toEqual(data.BEANS);
    await expect(
      card.locator('async-image').getByRole('img', { includeHidden: true }),
    ).toBeVisible();
  });

  test('a photo deleted in the form is taken off the bean when the form is saved', async ({
    page,
    baseURL,
  }) => {
    const { card } = await startWithPhoto(page, baseURL);

    await deletePhotoInForm(page);
    await saveBean(page);

    expect((await storedBean(page, BEANS.blend)).attachments).toEqual([]);
    await expect(card.locator('async-image')).toHaveCount(0);
  });

  test('a photo deleted in the form comes back with Undo', async ({
    page,
    baseURL,
  }) => {
    const { data } = await startWithPhoto(page, baseURL);
    const { attachments } = data.BEANS.find(
      (bean) => bean.name === BEANS.blend,
    )!;

    await deletePhotoInForm(page);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(page.getByRole('group', { name: 'Photos, 1' })).toBeVisible();
    await saveBean(page);

    expect((await storedBean(page, BEANS.blend)).attachments).toEqual(
      attachments,
    );
  });
});

test('the photo made the cover photo in the form comes first once saved', async ({
  page,
  baseURL,
}) => {
  const photos = [
    'water-presets/empirical-water-spring',
    'water-presets/empirical-water-glacial',
  ].map((_name) => `${baseURL}/assets/img/${_name}.png`);
  await startWithBeanPhotos(page, photos);
  await beanAction(page, BEANS.blend, 'Edit');

  await page
    .getByRole('button', { name: 'Photo 2 of 2, open', exact: true })
    .click();
  await page.getByRole('button', { name: 'Make cover photo' }).click();
  await expect(
    page.getByRole('button', {
      name: 'Photo 1 of 2, cover photo, open',
      exact: true,
    }),
  ).toBeFocused();
  await saveBean(page);

  expect((await storedBean(page, BEANS.blend)).attachments).toEqual([
    photos[1],
    photos[0],
  ]);
});

test('a photo whose file is missing says how to delete it, in the gallery and the form', async ({
  page,
  baseURL,
}) => {
  // The web build reads no photo files: a stored path stands for a file
  // missing on this device, as after restoring a backup without photos.
  await startWithBeanPhotos(page, [
    `${baseURL}/assets/img/water-presets/empirical-water-spring.png`,
    'photo_missing.jpg',
  ]);

  await beanAction(page, BEANS.blend, 'Photo Gallery');
  const gallery = photoGallery(page, BEANS.blend);
  await gallery.getByRole('button', { name: 'Next photo' }).click();
  await expect(
    gallery.getByRole('img', {
      name: `${BEANS.blend}, photo 2 of 2, not found`,
      exact: true,
    }),
  ).toBeVisible();
  await expect(gallery.getByText('Photo not found')).toBeVisible();
  await expect(
    gallery.getByText(
      'The file is missing on this device. Delete it via “Edit”.',
    ),
  ).toBeVisible();
  await gallery.getByRole('button', { name: 'Close', exact: true }).click();
  await dialogsClosed(page);

  // In the form it can only be deleted, not made the cover photo.
  await beanAction(page, BEANS.blend, 'Edit');
  await page
    .getByRole('button', { name: 'Photo 2 of 2, open', exact: true })
    .click();
  const photo = photoGallery(page, BEANS.blend);
  await expect(
    photo.getByRole('button', { name: 'Delete photo' }),
  ).toBeVisible();
  await expect(
    photo.getByRole('button', { name: 'Make cover photo' }),
  ).toHaveCount(0);
});

test('the photos in the bean details open the gallery at the photo tapped', async ({
  page,
  baseURL,
}) => {
  const photos = [
    'water-presets/empirical-water-spring',
    'water-presets/empirical-water-glacial',
  ].map((_name) => `${baseURL}/assets/img/${_name}.png`);
  await startWithBeanPhotos(page, photos);
  await beanAction(page, BEANS.blend, 'All details');

  const group = page.getByRole('region', { name: 'Photos', exact: true });
  const second = group.getByRole('button', {
    name: 'Photo 2 of 2, open',
    exact: true,
  });
  await second.click();
  const gallery = photoGallery(page, BEANS.blend);
  await expect(
    gallery.getByText('Photo 2 of 2', { exact: true }),
  ).toBeVisible();
  await expect(galleryPhoto(gallery, BEANS.blend, 2, 2)).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(gallery).toHaveCount(0);
  await expect(second).toBeFocused();
});

test.describe('with the largest text on the smallest phone', () => {
  test.use({ textSize: '200%', viewport: { width: 320, height: 568 } });

  test('a missing photo grows and scrolls instead of cutting its words, the name below ×', async ({
    page,
    baseURL,
  }) => {
    await startWithBeanPhotos(page, [
      `${baseURL}/assets/img/water-presets/empirical-water-spring.png`,
      'photo_missing.jpg',
    ]);
    await beanAction(page, BEANS.blend, 'Photo Gallery');
    const gallery = photoGallery(page, BEANS.blend);
    await gallery.getByRole('button', { name: 'Next photo' }).click();
    const photo = gallery.getByRole('img', {
      name: `${BEANS.blend}, photo 2 of 2, not found`,
      exact: true,
    });
    await expect(photo).toBeVisible();

    // Each line can be scrolled to and then shows whole.
    for (const words of [
      'Photo not found',
      'The file is missing on this device. Delete it via “Edit”.',
    ]) {
      const shown = gallery.getByText(words, { exact: true });
      await shown.scrollIntoViewIfNeeded();
      await expect(shown).toBeInViewport({ ratio: 1 });
    }
    // The keys scroll it too.
    await photo.focus();
    await expect(photo).toBeFocused();

    const close = gallery.getByRole('button', { name: 'Close', exact: true });
    const name = gallery.getByRole('heading', { name: BEANS.blend });
    const closeBox = (await close.boundingBox())!;
    expect((await name.boundingBox())!.y).toBeGreaterThanOrEqual(
      closeBox.y + closeBox.height,
    );
  });

  test('the sheet "No access" lets the keys reach its words', async ({
    page,
    native,
  }) => {
    await native.mockCapacitor<CameraPlugin>('Camera', {
      getPhoto: () => {
        throw new NativeError('User denied access to camera');
      },
    });
    await startWithSkippedFirstRun(page);
    await page.getByRole('tab', { name: 'Beans' }).click();
    await page.getByRole('button', { name: 'Add bean' }).click();
    await openMoreFields(page);
    await page.getByRole('button', { name: 'Add Photo' }).click();
    await page.getByRole('menuitem', { name: 'Take photo' }).click();
    const denied = dialogTitled(page, 'No access to camera and photos');
    await expect(denied.getByRole('button', { name: 'Ok' })).toBeVisible();
    await settle(page);

    const results = await axe(page)
      .include('app-notice-sheet')
      .withRules(['scrollable-region-focusable'])
      .analyze();
    expect(results.violations.map(({ id }) => id)).toEqual([]);
    await expect(
      denied.getByRole('region', { name: 'No access to camera and photos' }),
    ).toBeVisible();
  });
});
