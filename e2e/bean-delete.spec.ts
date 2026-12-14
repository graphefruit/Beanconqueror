import { expect, test } from './fixtures';
import { BEANS } from './support/bean-data';
import {
  beanAction,
  beanCard,
  beanNames,
  beanStateCount,
  dialogsClosed,
  NO_BEAN_FILTER,
  openBeansTab,
  seededBean,
  startWithBeans,
  storedBeanFilters,
  storedBeans,
  tabName,
} from './support/beans';
import { readStoredValue } from './support/stored-values';
import { toast } from './support/toast';

/**
 * Deleting a bean: after the delete sheet the bean and all of its brews are
 * removed, and each removed entry leaves a local note.
 */

interface StoredBrew {
  bean: string;
  config: { uuid: string };
}

test('deleting a bean removes it and its brews after the delete sheet', async ({
  page,
}) => {
  const data = await startWithBeans(page, {
    settings: {
      bean_filter: {
        OPEN: NO_BEAN_FILTER,
        FROZEN: NO_BEAN_FILTER,
        ARCHIVED: { ...NO_BEAN_FILTER, favourite: true },
      },
    },
  });
  const bean = seededBean(data, BEANS.overused);
  const brews = data.BREWS.filter((brew) => brew.bean === bean.config.uuid);
  expect(brews).toHaveLength(3);

  await beanAction(page, BEANS.overused, 'Delete');
  // The delete sheet of the other equipment, named by the bean.
  const sheet = page.getByRole('dialog', {
    name: `Delete “${BEANS.overused}”?`,
  });
  await expect(sheet).toBeVisible();
  await expect(
    page.getByText(
      'Deleting also removes 3 brews with this bean. All data is backed up first.',
    ),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Archive instead' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await dialogsClosed(page);
  await expect(beanCard(page, BEANS.overused)).toBeVisible();
  expect(await storedBeans(page)).toHaveLength(14);

  const names = await beanNames(page);
  const next = names[names.indexOf(BEANS.overused) + 1];
  await beanAction(page, BEANS.overused, 'Delete');
  await expect(sheet).toBeVisible();
  await page.getByRole('button', { name: 'Delete bean and 3 brews' }).click();

  await expect(toast(page, 'Bean has been deleted')).toBeVisible();
  await dialogsClosed(page);
  await expect(beanCard(page, BEANS.overused)).toHaveCount(0);
  // The focus goes on to the bean at its place in the list.
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document.activeElement
            ?.closest('app-bean-card')
            ?.querySelector('.title')?.textContent,
      ),
    )
    .toContain(next);
  await expect.poll(() => beanStateCount(page, 'Available')).toBe(6);

  const device = await readStoredValue<{ device_id: string }>(page, 'DEVICE');
  await expect
    .poll(async () => (await storedBeans(page)).map((entry) => entry.name))
    .not.toContain(BEANS.overused);
  expect(await storedBeans(page)).toHaveLength(13);
  const storedBrews =
    (await readStoredValue<StoredBrew[]>(page, 'BREWS')) ?? [];
  expect(storedBrews.map((brew) => brew.config.uuid)).toEqual(
    data.BREWS.filter((brew) => brew.bean !== bean.config.uuid).map(
      (brew) => brew.config.uuid,
    ),
  );

  // One note per removed entry: the brews first, then the bean. The entries
  // were never changed on this device, so their revision is 0.
  const note = (collection: string, uuid: string) => ({
    collection,
    uuid,
    deleted_at: expect.any(Number),
    device_id: device?.device_id,
    rev: 0,
  });
  const notes = [
    ...brews.map((brew) => note('BREWS', brew.config.uuid)),
    note('BEANS', bean.config.uuid),
  ];
  await expect
    .poll(() => readStoredValue(page, 'DELETION_JOURNAL'))
    .toEqual(notes);

  // Deleting from the sheet keeps the stored filters (V5 T3).
  await expect
    .poll(async () => (await storedBeanFilters(page))?.ARCHIVED)
    .toMatchObject({ favourite: true });

  await page.getByRole('tab', { name: 'Brews', exact: true }).click();
  await expect(
    page.getByRole('tab', { name: /^Current/ }),
  ).toHaveAccessibleName(tabName('Current ( 2 )'));

  // Bean, brews and notes are the same after a restart.
  await page.goto('/');
  await openBeansTab(page);
  await expect.poll(() => beanStateCount(page, 'Available')).toBe(6);
  await expect(beanCard(page, BEANS.overused)).toHaveCount(0);
  expect(await storedBeans(page)).toHaveLength(13);
  expect(await readStoredValue<StoredBrew[]>(page, 'BREWS')).toHaveLength(
    data.BREWS.length - brews.length,
  );
  expect(await readStoredValue(page, 'DELETION_JOURNAL')).toEqual(notes);
});
