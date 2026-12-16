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
import { toast } from './support/toast';

/**
 * Archiving a bean and bringing it back, including what happens to the
 * stored filters of the bean list.
 */

test('a bean is archived with a rating and a note and can be brought back', async ({
  page,
}) => {
  await startWithBeans(page);

  await beanAction(page, BEANS.alpha, 'Archive');
  await expect(page.getByText('Average Brew Rating')).toBeVisible();
  await expect(
    page.getByRole('dialog', { name: 'Archive coffee bean' }),
  ).toBeVisible();
  // The rating offered and the fields of the dialog are checked by unit
  // tests.
  await page.getByRole('textbox', { name: 'Notes' }).fill('Leer getrunken');
  await page.getByRole('button', { name: 'Archive', exact: true }).click();

  await expect(toast(page, 'Bean has been archived')).toBeVisible();
  await dialogsClosed(page);
  await expect.poll(() => beanStateCount(page, 'Available')).toBe(6);
  await expect.poll(() => beanStateCount(page, 'Archive')).toBe(4);
  expect(await storedBean(page, BEANS.alpha)).toMatchObject({
    finished: true,
    rating: 3,
    note: 'Leer getrunken',
  });

  await showBeanSegment(page, 'Archive');
  await beanCardHead(page, BEANS.alpha).click();
  await beanCard(page, BEANS.alpha)
    .getByRole('button', { name: /^More actions for / })
    .click();
  await expect(
    page.getByRole('menuitem', { name: 'Archive', exact: true }),
  ).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'Unarchive', exact: true }).click();

  await expect(toast(page, 'Bean has been unarchived')).toBeVisible();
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
  await expect(page.getByText('Average Brew Rating')).toBeVisible();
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
