import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { BEANS } from './support/bean-data';
import {
  beanAction,
  beanCard,
  beanCardHead,
  beanCards,
  beanFilterButton,
  beanStateCount,
  dialogsClosed,
  NO_BEAN_FILTER,
  showBeanSegment,
  startWithBeans,
  storedBean,
  storedBeanFilters,
} from './support/beans';
import { toast, toastButton } from './support/toast';

/**
 * Archiving a bean and bringing it back, including what happens to the
 * stored filters of the bean list.
 */

/**
 * The sheet "Archive “Alpha”?". Ionic puts the dialog role into the shadow
 * root of the modal, so its controls are found on the page.
 */
function archiveSheet(page: Page) {
  return page.getByRole('heading', {
    level: 1,
    name: `Archive “${BEANS.alpha}”?`,
  });
}

test('a bean is archived with a rating and a note, undone and brought back', async ({
  page,
}) => {
  await startWithBeans(page);
  const before = await storedBean(page, BEANS.alpha);

  await beanAction(page, BEANS.alpha, 'Archive');
  await expect(archiveSheet(page)).toBeVisible();
  // What stays and where the bean is found follow the title.
  await expect(
    page.getByText('You’ll find the bean under “Archive” in the filter.'),
  ).toBeVisible();
  // The rating offered and the fields of the sheet are checked by unit
  // tests.
  await page.getByRole('textbox', { name: 'Notes' }).fill('Leer getrunken');
  await page.getByRole('button', { name: 'Archive', exact: true }).click();

  const archived = `“${BEANS.alpha}” archived`;
  await expect(toast(page, archived)).toBeVisible();
  await dialogsClosed(page);
  await expect.poll(() => beanStateCount(page, 'Available')).toBe(6);
  await expect.poll(() => beanStateCount(page, 'Archive')).toBe(4);
  expect(await storedBean(page, BEANS.alpha)).toMatchObject({
    finished: true,
    rating: 3,
    note: 'Leer getrunken',
  });

  // Undo takes rating and note back with the archive mark.
  await toastButton(page, archived, 'Undo').click();
  await expect
    .poll(async () => (await storedBean(page, BEANS.alpha)).finished)
    .toBe(false);
  expect(await storedBean(page, BEANS.alpha)).toMatchObject({
    rating: before.rating,
    note: before.note,
  });
  await expect.poll(() => beanStateCount(page, 'Available')).toBe(7);

  await beanAction(page, BEANS.alpha, 'Archive');
  await expect(archiveSheet(page)).toBeVisible();
  await page.getByRole('textbox', { name: 'Notes' }).fill('Leer getrunken');
  await page.getByRole('button', { name: 'Archive', exact: true }).click();
  await toastButton(page, archived, 'Close').click();
  await dialogsClosed(page);

  await showBeanSegment(page, 'Archive');
  await beanCardHead(page, BEANS.alpha).click();
  await beanCard(page, BEANS.alpha)
    .getByRole('button', { name: /^More actions for / })
    .click();
  await expect(
    page.getByRole('menuitem', { name: 'Archive', exact: true }),
  ).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'Restore', exact: true }).click();

  await expect(toast(page, `“${BEANS.alpha}” restored`)).toBeVisible();
  await expect.poll(() => beanStateCount(page, 'Available')).toBe(7);
  await expect.poll(() => beanStateCount(page, 'Archive')).toBe(3);
  // The rating and the note of the archiving stay.
  expect(await storedBean(page, BEANS.alpha)).toMatchObject({
    finished: false,
    rating: 3,
    note: 'Leer getrunken',
  });
  // Neither step sets a filter: the list shows the beans in stock again.
  await showBeanSegment(page, 'Available');
  await expect(beanFilterButton(page)).not.toHaveAccessibleName(/filter set/);
  await expect(beanCard(page, BEANS.alpha)).toBeVisible();
});

test('a cancelled archive dialog keeps the stored filters', async ({
  page,
}) => {
  await startWithBeans(page, {
    settings: {
      bean_filter: {
        OPEN: NO_BEAN_FILTER,
        FROZEN: { ...NO_BEAN_FILTER, favourite: true },
        ARCHIVED: NO_BEAN_FILTER,
      },
    },
  });
  // No frozen bean is a favourite.
  await expect.poll(() => beanStateCount(page, 'Frozen')).toBe(4);

  await beanAction(page, BEANS.alpha, 'Archive');
  await expect(archiveSheet(page)).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await dialogsClosed(page);

  expect((await storedBean(page, BEANS.alpha)).finished).toBe(false);
  // The sheet no longer resets the filters when nothing was archived.
  await expect
    .poll(async () => (await storedBeanFilters(page))?.FROZEN)
    .toMatchObject({ favourite: true });

  // The list keeps to the filters of the beans in stock: both frozen cards
  // show.
  await showBeanSegment(page, 'Frozen');
  await expect(beanCards(page)).toHaveCount(2);
});
