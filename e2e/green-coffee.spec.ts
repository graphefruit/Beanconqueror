import { expect, test } from './fixtures';
import { BEAN_TEST_NOW, dialogsClosed } from './support/beans';
import { detailValue } from './support/details';
import { openFromProfile, showProfileHub } from './support/profile';
import {
  createRoastingDataSet,
  deleteSheet,
  GREEN_BEANS,
  greenBeanAction,
  greenBeanCard,
  greenBeanNames,
  machineCard,
  MACHINES,
  openGreenBeanCard,
  openMachineCard,
  openRoastingMachinePage,
  roastHeadPieces,
  roastHistoryPage,
  roastMask,
  startWithGreenBeans,
  storedGreenBean,
  storedGreenBeans,
  storedRoastedBeans,
} from './support/roasting';
import { seedDatabase } from './support/seed';
import { readStoredValue } from './support/stored-values';
import { toast, toastButton } from './support/toast';

/**
 * The green coffee (@date: last roasted and purchase dates order the list): the way from the
 * profile, the list with its stock, search, sheet and archive filter, the details with the roasts,
 * roasting from a card, and archiving and deleting with Undo.
 */

const searchbox = (page: Parameters<typeof greenBeanCard>[0]) =>
  page.getByRole('searchbox', { name: 'Search green beans' });

test('the profile leads to the green coffee and back, the list title first', async ({
  page,
}) => {
  await startWithGreenBeans(page);
  await page.getByRole('button', { name: 'Back to Profile' }).click();
  await expect(page).toHaveURL(/\/home\/profile$/);
  // The current ones are counted; the archived one is not.
  await expect(
    page.getByRole('button', { name: /^Green beans/ }),
  ).toHaveAccessibleName(/3 green beans/);
  await expect(
    page.getByRole('button', { name: /^Roasting Machines/ }),
  ).toHaveAccessibleName(/3 roasting machines/);

  await openFromProfile(page, 'Green beans');
  await expect(page).toHaveURL(/\/home\/profile\/green-beans$/);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Green beans' }),
  ).toBeFocused();
  await expect(page.getByRole('tab', { name: 'Profile' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
});

test('the profile lists neither while roasting is switched off', async ({
  page,
}) => {
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(
    page,
    createRoastingDataSet({ show_roasting_section: false }),
  );
  await page.goto('/');
  await showProfileHub(page);
  await expect(page.getByRole('button', { name: /^Grinders/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Green beans/ })).toHaveCount(
    0,
  );
});

test('a card shows the stock and the roasts; opened, it roasts and shows the details', async ({
  page,
}) => {
  const data = createRoastingDataSet();
  await startWithGreenBeans(page, data);
  const brazil = data.GREEN_BEANS.find(
    (bean) => bean.name === GREEN_BEANS.brazil,
  )!;

  // The one never roasted first; the archived one only with the filter.
  expect((await greenBeanNames(page))[0]).toBe(GREEN_BEANS.ethiopia);
  expect(await greenBeanNames(page)).not.toContain(GREEN_BEANS.sumatra);
  const card = greenBeanCard(page, GREEN_BEANS.brazil);
  // 300 g and 1200 g were roasted of the 5000 g.
  await expect(card).toContainText('3,500 g of 5,000 g');
  await expect(detailValue(page, 'Roast count', card)).toHaveText('2');

  await openGreenBeanCard(page, GREEN_BEANS.brazil);
  await card.getByRole('button', { name: 'Roast', exact: true }).click();
  await expect(roastHeadPieces(page)).toHaveText([
    GREEN_BEANS.brazil,
    'green bean',
    /^[\d,.]+\s?g\sleft$/,
  ]);
  const mask = roastMask(page);
  await mask.getByRole('textbox', { name: /^Green bean weight/ }).fill('120');
  await mask
    .getByRole('textbox', { name: /^Weight after roasting/ })
    .fill('101');
  await mask.getByRole('button', { name: 'Save' }).click();
  await expect(toast(page, 'Roasted bean added')).toBeVisible();
  await dialogsClosed(page);
  const roasts = await storedRoastedBeans(page, GREEN_BEANS.brazil);
  expect(
    roasts.some(
      (bean) =>
        bean.bean_roast_information.bean_uuid === brazil.config.uuid &&
        bean.bean_roast_information.green_bean_weight === 120,
    ),
  ).toBe(true);
  await expect(detailValue(page, 'Roast count', card)).toHaveText('3');
  await expect(card).toContainText('3,380 g of 5,000 g');

  await card.getByRole('button', { name: 'Details', exact: true }).click();
  await expect(page).toHaveURL(
    new RegExp(`/home/profile/green-beans/${brazil.config.uuid}$`),
  );
  await expect(
    page
      .getByRole('region', { name: 'Roasts' })
      .filter({ visible: true })
      .getByRole('button'),
  ).toHaveCount(3);
  // The footer roasts too.
  await page
    .getByRole('contentinfo')
    .filter({ visible: true })
    .getByRole('button', { name: 'Roast', exact: true })
    .click();
  await expect(roastMask(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await dialogsClosed(page);
});

test('"All roasts" of a green bean and of a machine is the next page on a phone', async ({
  page,
}) => {
  const data = createRoastingDataSet();
  const brazil = data.GREEN_BEANS.find(
    (bean) => bean.name === GREEN_BEANS.brazil,
  )!;
  const first = data.BEANS.find(
    (bean) => bean.bean_roast_information.bean_uuid === brazil.config.uuid,
  )!;
  const machine = first.bean_roast_information.roaster_machine;
  // Five more roasts of the same green bean on the same machine: seven, two more than the detail lists.
  for (let i = 1; i <= 5; i++) {
    data.BEANS.push({
      ...first,
      name: `${first.name} ${i}`,
      config: { ...first.config, uuid: `${first.config.uuid}-more-${i}` },
    });
  }
  await startWithGreenBeans(page, data);

  await greenBeanAction(page, GREEN_BEANS.brazil, 'Details');
  const detail = `/home/profile/green-beans/${brazil.config.uuid}`;
  await expect(page).toHaveURL(new RegExp(`${detail}$`));
  await page
    .getByRole('button', { name: /^All roasts, 7/ })
    .filter({ visible: true })
    .click();
  await expect(page).toHaveURL(new RegExp(`${detail}/roasts$`));
  await expect(
    roastHistoryPage(page).getByRole('heading', { level: 1, name: 'Roasts' }),
  ).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Profile' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await roastHistoryPage(page)
    .getByRole('button', { name: 'Back', exact: true })
    .click();
  await expect(page).toHaveURL(new RegExp(`${detail}$`));

  const machineDetail = `/home/profile/roasting-machines/${machine}`;
  await openRoastingMachinePage(page);
  await openMachineCard(page, MACHINES.aillio);
  await machineCard(page, MACHINES.aillio)
    .getByRole('button', { name: 'Details', exact: true })
    .click();
  await expect(page).toHaveURL(new RegExp(`${machineDetail}$`));
  await page
    .getByRole('button', { name: /^All roasts, 7/ })
    .filter({ visible: true })
    .click();
  await expect(page).toHaveURL(new RegExp(`${machineDetail}/roasts$`));
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await roastHistoryPage(page)
    .getByRole('button', { name: 'Back', exact: true })
    .click();
  await expect(page).toHaveURL(new RegExp(`${machineDetail}$`));
});

test('the search finds by origin and in the archive, which the card names', async ({
  page,
}) => {
  await startWithGreenBeans(page);

  await searchbox(page).fill('kenya');
  await searchbox(page).blur();
  expect(await greenBeanNames(page)).toEqual([GREEN_BEANS.kenya]);
  await expect(
    page.getByRole('paragraph').filter({ hasText: '1 of 3 green beans' }),
  ).toBeVisible();

  await searchbox(page).fill('sumatra');
  await searchbox(page).blur();
  expect(await greenBeanNames(page)).toEqual([GREEN_BEANS.sumatra]);
  await expect(
    page
      .getByRole('paragraph')
      .filter({ hasText: '1 of 4 green beans · 1 archived' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', {
      name: new RegExp(`^${GREEN_BEANS.sumatra} ?, Archived`),
    }),
  ).toBeVisible();

  await searchbox(page).fill('java');
  await searchbox(page).blur();
  await expect(page.getByText('No green beans for “java”.')).toBeVisible();
});

test('the sheet sorts by name and shows the archive as a filter, the sort stored', async ({
  page,
}) => {
  await startWithGreenBeans(page);

  await page
    .getByRole('button', { name: /^Sort and filter/ })
    .filter({ visible: true })
    .click();
  await page.getByRole('radio', { name: 'Name', exact: true }).click();
  await page.getByRole('checkbox', { name: /^Archive/ }).click();
  await page
    .getByRole('button', { name: 'Show 4 green beans', exact: true })
    .click();
  await dialogsClosed(page);
  await expect(
    page.getByRole('button', { name: /^Sort and filter, .*, 1 filter set$/ }),
  ).toHaveCount(1);

  expect(await greenBeanNames(page)).toEqual([
    GREEN_BEANS.brazil,
    GREEN_BEANS.ethiopia,
    GREEN_BEANS.kenya,
    GREEN_BEANS.sumatra,
  ]);
  await expect(
    page
      .getByRole('paragraph')
      .filter({ hasText: '4 of 4 green beans · 1 archived' }),
  ).toBeVisible();
  const settings = await readStoredValue<
    { green_bean_sort: { OPEN: unknown } }[]
  >(page, 'SETTINGS');
  expect(settings?.[0].green_bean_sort.OPEN).toEqual({
    sort_after: 'NAME',
    sort_order: 'ASCENDING',
  });

  // The chip leaves the archive.
  await page.getByRole('button', { name: 'Archive, remove filter' }).click();
  await expect
    .poll(() => greenBeanNames(page))
    .not.toContain(GREEN_BEANS.sumatra);
});

test('archiving offers Undo, and the archived one is taken back by its main button', async ({
  page,
}) => {
  await startWithGreenBeans(page);
  const message = `“${GREEN_BEANS.kenya}” archived`;

  await greenBeanAction(page, GREEN_BEANS.kenya, 'Archive');
  await expect(greenBeanCard(page, GREEN_BEANS.kenya)).toHaveCount(0);
  await toastButton(page, message, 'Undo').click();
  await expect(greenBeanCard(page, GREEN_BEANS.kenya)).toBeVisible();
  await expect
    .poll(
      async () => (await storedGreenBean(page, GREEN_BEANS.kenya))?.finished,
    )
    .toBe(false);

  await greenBeanAction(page, GREEN_BEANS.kenya, 'Archive');
  await toastButton(page, message, 'Close').click();
  await expect
    .poll(
      async () => (await storedGreenBean(page, GREEN_BEANS.kenya))?.finished,
    )
    .toBe(true);

  await searchbox(page).fill(GREEN_BEANS.kenya);
  await searchbox(page).blur();
  const card = await openGreenBeanCard(page, GREEN_BEANS.kenya);
  await card.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect
    .poll(
      async () => (await storedGreenBean(page, GREEN_BEANS.kenya))?.finished,
    )
    .toBe(false);
});

test('a green bean without roasts is deleted unasked once Undo is gone', async ({
  page,
}) => {
  const data = createRoastingDataSet();
  await startWithGreenBeans(page, data);
  const message = `“${GREEN_BEANS.ethiopia}” deleted`;

  await greenBeanAction(page, GREEN_BEANS.ethiopia, 'Delete');
  await expect(toast(page, message)).toBeVisible();
  await expect(greenBeanCard(page, GREEN_BEANS.ethiopia)).toHaveCount(0);
  // Nothing is deleted while Undo is offered.
  expect(await storedGreenBeans(page)).toHaveLength(4);
  await toastButton(page, message, 'Undo').click();
  await expect(greenBeanCard(page, GREEN_BEANS.ethiopia)).toBeVisible();

  await greenBeanAction(page, GREEN_BEANS.ethiopia, 'Delete');
  await toastButton(page, message, 'Close').click();
  await expect
    .poll(async () => (await storedGreenBeans(page)).map((bean) => bean.name))
    .toEqual([GREEN_BEANS.kenya, GREEN_BEANS.brazil, GREEN_BEANS.sumatra]);
});

test('deleting a green bean with roasts names them and archives instead on the main answer', async ({
  page,
}) => {
  const data = createRoastingDataSet();
  await startWithGreenBeans(page, data);

  await greenBeanAction(page, GREEN_BEANS.brazil, 'Delete');
  await expect(
    page.getByRole('dialog', { name: `Delete “${GREEN_BEANS.brazil}”?` }),
  ).toBeVisible();
  const sheet = deleteSheet(page);
  await expect(sheet).toContainText(
    /^.*2 roasted beans and \d+ brews are deleted with it\./,
  );
  await expect(sheet).toContainText('All data is backed up first.');
  await sheet.getByRole('button', { name: 'Archive instead' }).click();
  await dialogsClosed(page);
  await expect
    .poll(
      async () => (await storedGreenBean(page, GREEN_BEANS.brazil))?.finished,
    )
    .toBe(true);
  // Nothing is deleted: the beans roasted from it stay.
  expect(await readStoredValue<unknown[]>(page, 'BEANS')).toHaveLength(
    data.BEANS.length,
  );
});

test('"Buy again" adds a copy of the green bean', async ({ page }) => {
  await startWithGreenBeans(page);

  await greenBeanAction(page, GREEN_BEANS.kenya, 'Buy again');
  await expect(
    page.getByRole('dialog', { name: 'Add green bean' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(toast(page, 'Green bean added')).toBeVisible();
  await dialogsClosed(page);
  expect(
    (await storedGreenBeans(page)).filter(
      (bean) => bean.name === GREEN_BEANS.kenya,
    ),
  ).toHaveLength(2);
});
