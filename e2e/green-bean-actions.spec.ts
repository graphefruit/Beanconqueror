import { expect, test } from './fixtures';
import {
  beanCardValue,
  dialogsClosed,
  NO_BEAN_FILTER,
  showTab,
  storedBeans,
} from './support/beans';
import {
  createRoastingDataSet,
  GREEN_BEANS,
  greenBeanAction,
  greenBeanCard,
  greenBeanNames,
  greenBeanSegment,
  menuEntries,
  roastHeadPieces,
  roastMask,
  startWithGreenBeans,
  storedGreenBean,
  storedGreenBeans,
  storedRoastedBeans,
} from './support/roasting';
import { readStoredValue } from './support/stored-values';
import { toast } from './support/toast';

/**
 * Characterization of the menu of a green bean card as it works today: archiving, deleting a
 * green bean without roasts, roasting a bean from it and repeating it. Deleting a green bean with
 * roasts is in delete-with-brews.spec.ts.
 */

test('the menu offers archiving for a roastable green bean, unarchiving for an archived one', async ({
  page,
}) => {
  await startWithGreenBeans(page);

  expect(
    await menuEntries(
      page,
      greenBeanCard(page, GREEN_BEANS.brazil),
      GREEN_BEANS.brazil,
    ),
  ).toEqual(['Details', 'Roast', 'Repeat', 'Edit', 'Archive', 'Delete']);
  await showTab(greenBeanSegment(page, 'Archive'));
  expect(
    await menuEntries(
      page,
      greenBeanCard(page, GREEN_BEANS.sumatra),
      GREEN_BEANS.sumatra,
    ),
  ).toEqual(['Details', 'Roast', 'Repeat', 'Edit', 'Unarchive', 'Delete']);
});

test('unarchiving a green bean moves it back to the roastable ones', async ({
  page,
}) => {
  await startWithGreenBeans(page);
  await showTab(greenBeanSegment(page, 'Archive'));

  await greenBeanAction(page, GREEN_BEANS.sumatra, 'Unarchive');

  await expect(toast(page, 'Green bean unarchived')).toBeVisible();
  await dialogsClosed(page);
  await expect
    .poll(
      async () => (await storedGreenBean(page, GREEN_BEANS.sumatra))?.finished,
    )
    .toBe(false);
  await showTab(greenBeanSegment(page, 'Roastable'));
  expect(await greenBeanNames(page)).toContain(GREEN_BEANS.sumatra);
});

test('archiving a green bean moves it to the archive and resets the bean and brew filters', async ({
  page,
}) => {
  const data = createRoastingDataSet();
  const kenya = data.GREEN_BEANS.find(
    (bean) => bean.name === GREEN_BEANS.kenya,
  )!;
  const [settings] = data.SETTINGS;
  const favourites = { ...NO_BEAN_FILTER, favourite: true };
  await startWithGreenBeans(page, {
    ...data,
    SETTINGS: [
      {
        ...settings,
        bean_filter: {
          OPEN: favourites,
          ARCHIVED: favourites,
          FROZEN: favourites,
        },
      },
    ],
  });

  await greenBeanAction(page, GREEN_BEANS.kenya, 'Archive');

  await expect(toast(page, 'Green bean archived')).toBeVisible();
  await dialogsClosed(page);
  expect(await greenBeanNames(page)).toEqual([
    GREEN_BEANS.brazil,
    GREEN_BEANS.ethiopia,
  ]);
  expect(await storedGreenBean(page, GREEN_BEANS.kenya)).toEqual({
    ...kenya,
    finished: true,
    config: {
      ...kenya.config,
      rev: 1,
      updated_at: expect.any(Number),
      updated_by: expect.any(String),
    },
  });
  await expect
    .poll(async () => {
      const [after] =
        (await readStoredValue<
          { bean_filter: Record<string, { favourite: boolean }> }[]
        >(page, 'SETTINGS')) ?? [];
      return [
        after.bean_filter.OPEN.favourite,
        after.bean_filter.FROZEN.favourite,
      ];
    })
    .toEqual([false, false]);
  // The beans roasted from it stay as they are.
  expect(await storedBeans(page)).toEqual(data.BEANS);

  await showTab(greenBeanSegment(page, 'Archive'));
  expect(await greenBeanNames(page)).toEqual([
    GREEN_BEANS.kenya,
    GREEN_BEANS.sumatra,
  ]);
});

test('a green bean without roasts is deleted after a question', async ({
  page,
}) => {
  const data = createRoastingDataSet();
  await startWithGreenBeans(page, data);
  const ethiopia = data.GREEN_BEANS.find(
    (bean) => bean.name === GREEN_BEANS.ethiopia,
  )!;

  await greenBeanAction(page, GREEN_BEANS.ethiopia, 'Delete');
  const question = page.getByRole('alertdialog');
  await expect(question).toHaveAccessibleName(
    'Are you sure? Delete green bean? All beans roasted from it will be deleted as well!',
  );
  await question.getByRole('button', { name: 'Yes' }).click();

  await expect(toast(page, 'Green bean has been deleted')).toBeVisible();
  await dialogsClosed(page);
  expect(await greenBeanNames(page)).toEqual([
    GREEN_BEANS.brazil,
    GREEN_BEANS.kenya,
  ]);
  expect(await storedGreenBeans(page)).toEqual(
    data.GREEN_BEANS.filter((bean) => bean !== ethiopia),
  );
  expect(await storedBeans(page)).toEqual(data.BEANS);
  await expect
    .poll(() => readStoredValue(page, 'DELETION_JOURNAL'))
    .toEqual([
      expect.objectContaining({
        collection: 'GREEN_BEANS',
        uuid: ethiopia.config.uuid,
      }),
    ]);
});

test('"No" keeps the green bean', async ({ page }) => {
  const data = createRoastingDataSet();
  await startWithGreenBeans(page, data);

  await greenBeanAction(page, GREEN_BEANS.brazil, 'Delete');
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'No' })
    .click();

  await dialogsClosed(page);
  expect(await storedGreenBeans(page)).toEqual(data.GREEN_BEANS);
  expect(await storedBeans(page)).toEqual(data.BEANS);
});

test('"Roast" records a roast in the roast mask and adds the roasted bean', async ({
  page,
}) => {
  const data = createRoastingDataSet();
  await startWithGreenBeans(page, data);
  const brazil = data.GREEN_BEANS.find(
    (bean) => bean.name === GREEN_BEANS.brazil,
  )!;

  await greenBeanAction(page, GREEN_BEANS.brazil, 'Roast');
  await expect(
    page.getByRole('dialog', { name: 'Roast', exact: true }),
  ).toBeVisible();
  const mask = roastMask(page);
  await expect(roastHeadPieces(page)).toHaveText([
    GREEN_BEANS.brazil,
    'green coffee',
    /^[\d,.]+\s?g\sleft$/,
  ]);
  await mask.getByRole('textbox', { name: /^Green bean weight/ }).fill('120');
  // The app sets the colon of a time while it is typed.
  const length = mask.getByRole('textbox', { name: 'Roast length' });
  await length.pressSequentially('1030');
  await expect(length).toHaveValue('10:30');
  await mask
    .getByRole('textbox', { name: /^Weight after roasting/ })
    .fill('101');
  await expect(mask).toContainText('15.8');
  await mask.getByRole('textbox', { name: 'Notes' }).fill('First roast');
  await mask.getByRole('button', { name: 'Save' }).click();
  await expect(toast(page, 'Roasted bean added')).toBeVisible();
  await dialogsClosed(page);

  const [roasted] = (await storedRoastedBeans(page, GREEN_BEANS.brazil)).filter(
    (bean) => bean.bean_roast_information.green_bean_weight === 120,
  );
  expect(roasted.bean_roast_information).toEqual(
    expect.objectContaining({
      bean_uuid: brazil.config.uuid,
      roast_length: 630,
      green_bean_weight: 120,
    }),
  );
  expect(roasted.weight).toBe(101);
  // The note of this roast; the green bean's own note stays with it.
  expect(roasted.note).toBe('First roast');
  expect(roasted.bean_information.map((info) => info.country)).toEqual([
    'Brazil',
  ]);
  await expect(
    beanCardValue(greenBeanCard(page, GREEN_BEANS.brazil), 'Roast count'),
  ).toHaveText('3');
});

test('"Repeat" adds a roastable copy of the green bean', async ({ page }) => {
  const data = createRoastingDataSet();
  await startWithGreenBeans(page, data);
  const sumatra = data.GREEN_BEANS.find(
    (bean) => bean.name === GREEN_BEANS.sumatra,
  )!;

  await showTab(greenBeanSegment(page, 'Archive'));
  await greenBeanAction(page, GREEN_BEANS.sumatra, 'Repeat');
  await expect(
    page.getByRole('dialog', { name: 'Add green coffee' }),
  ).toBeVisible();
  const dialog = page.locator('ion-modal');
  await expect(
    dialog.getByRole('textbox', { name: 'Name', exact: true }),
  ).toHaveValue(GREEN_BEANS.sumatra);
  // The buy date is not taken over: it offers "Today" and "Yesterday".
  await expect(
    dialog.getByRole('group', { name: 'Buy date', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(toast(page, 'Green bean added')).toBeVisible();
  await dialogsClosed(page);
  expect(await greenBeanNames(page)).toEqual([GREEN_BEANS.sumatra]);
  await showTab(greenBeanSegment(page, 'Roastable'));
  expect(await greenBeanNames(page)).toEqual([
    GREEN_BEANS.brazil,
    GREEN_BEANS.ethiopia,
    GREEN_BEANS.kenya,
    GREEN_BEANS.sumatra,
  ]);
  const copies = (await storedGreenBeans(page)).filter(
    (bean) => bean.name === GREEN_BEANS.sumatra,
  );
  expect(copies).toHaveLength(2);
  expect(copies[1]).toEqual({
    ...sumatra,
    date: '',
    finished: false,
    // A green bean without origins gets an empty one, as a new green bean does.
    bean_information: [{ percentage: 100 }],
    config: expect.objectContaining({ rev: 1 }),
  });
  expect(copies[1].config.uuid).not.toBe(sumatra.config.uuid);
});
