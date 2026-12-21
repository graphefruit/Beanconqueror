import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { pressHardwareBack } from './support/back-button';
import { closeBeanPage, dialogsClosed } from './support/beans';
import {
  createRoastingDataSet,
  GREEN_BEANS,
  greenBeanAction,
  greenBeanCard,
  greenBeanNames,
  startWithGreenBeans,
  storedGreenBean,
  storedGreenBeans,
  textField,
} from './support/roasting';
import { readStoredValue } from './support/stored-values';
import { toast } from './support/toast';

/**
 * Adding, editing and showing a green bean: the bean page with the fields of a green bean for
 * adding and editing, and its details with the stock and the roasts of the green bean.
 */

const DISCARD_QUESTION = /Bean information has been changed/;

async function openAddGreenBean(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Add green bean' }).click();
  // A trial click waits until the dialog has finished sliding in.
  await page.getByRole('button', { name: 'Save' }).click({ trial: true });
}

/** Opens "More fields", where the rarer fields of a green bean wait. */
async function openMoreFields(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^More fields/ }).click();
}

test('a green bean is added with the values of its page', async ({ page }) => {
  const data = createRoastingDataSet();
  await startWithGreenBeans(page, data);

  await openAddGreenBean(page);
  await expect(
    page.getByRole('dialog', { name: 'Add green bean' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Add green bean' }),
  ).toBeVisible();
  await textField(page, 'Name').fill('Colombia Huila');
  await textField(page, /^Weight/).fill('3000');
  await textField(page, 'Cost').fill('40');
  await textField(page, 'Flavour profile').fill('Caramel');
  await openMoreFields(page);
  // Archiving comes with editing only.
  await expect(page.getByRole('switch', { name: 'Archive' })).toHaveCount(0);
  await page.getByRole('switch', { name: 'Decaffeinated' }).click();
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(toast(page, 'Green bean added')).toBeVisible();
  await dialogsClosed(page);
  // Never roasted, it is among the first, by name with the other one without a buy date.
  expect((await greenBeanNames(page)).slice(0, 2)).toEqual([
    'Colombia Huila',
    GREEN_BEANS.ethiopia,
  ]);

  const device = await readStoredValue<{ device_id: string }>(page, 'DEVICE');
  const stored = await storedGreenBeans(page);
  expect(stored.slice(0, -1)).toEqual(data.GREEN_BEANS);
  expect(stored.at(-1)).toEqual({
    name: 'Colombia Huila',
    note: '',
    date: '',
    aromatics: 'Caramel',
    weight: 3000,
    finished: false,
    cost: 40,
    attachments: [],
    cupping_points: '',
    decaffeinated: true,
    url: '',
    ean_article_number: '',
    rating: 0,
    bean_information: [{ percentage: 100 }],
    config: {
      uuid: expect.any(String),
      unix_timestamp: expect.any(Number),
      created_at: expect.any(Number),
      updated_at: expect.any(Number),
      rev: 1,
      updated_by: device?.device_id,
    },
  });
});

test('a green bean without a name is not added', async ({ page }) => {
  const data = createRoastingDataSet();
  await startWithGreenBeans(page, data);

  await openAddGreenBean(page);
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(textField(page, 'Name')).toHaveAttribute('aria-invalid', 'true');
  await expect(
    page.getByRole('dialog', { name: 'Add green bean' }),
  ).toBeVisible();

  await closeBeanPage(page);
  await dialogsClosed(page);
  expect(await storedGreenBeans(page)).toEqual(data.GREEN_BEANS);
});

test('saving an edited green bean stores the changed values', async ({
  page,
}) => {
  const data = createRoastingDataSet();
  await startWithGreenBeans(page, data);
  const before = data.GREEN_BEANS.find(
    (bean) => bean.name === GREEN_BEANS.brazil,
  )!;

  await greenBeanAction(page, GREEN_BEANS.brazil, 'Edit');
  await expect(
    page.getByRole('dialog', { name: 'Edit green bean' }),
  ).toBeVisible();
  for (const [field, value] of [
    ['Name', GREEN_BEANS.brazil],
    [/^Weight/, '5000'],
    ['Cost', '45.00'],
    ['Flavour profile', 'Nutty'],
    ['Cupping points', '86'],
    ['Website', 'https://example.com/brazil'],
    ['EAN / Articlenumber', '4006381333931'],
    ['Notes', 'Natural\nfrom the cooperative'],
  ] as const) {
    await expect(textField(page, field)).toHaveValue(value);
  }
  // The rating on the scale of the beans, here 5: as stars.
  await expect(
    page
      .getByRole('radiogroup', { name: 'Rating' })
      .getByRole('radio', { name: '4 of 5' }),
  ).toBeChecked();
  await expect(
    page.getByRole('button', { name: 'Buy date: 30.01.2026' }),
  ).toBeVisible();
  // What is left after the roasts of the green bean.
  await expect(
    // eslint-disable-next-line playwright/no-raw-locators -- the form by its id, as Home also says "Stock"
    page.locator('#bean-form').getByText('Stock', { exact: true }),
  ).toBeVisible();
  await openMoreFields(page);
  await expect(page.getByRole('switch', { name: 'Archive' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add Photo' })).toBeVisible();

  await textField(page, 'Name').fill('Brazil Cerrado Mineiro');
  await textField(page, /^Weight/).fill('4500');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(toast(page, 'Green bean edited')).toBeVisible();
  await dialogsClosed(page);
  await expect(greenBeanCard(page, 'Brazil Cerrado Mineiro')).toBeVisible();

  const device = await readStoredValue<{ device_id: string }>(page, 'DEVICE');
  expect(await storedGreenBean(page, 'Brazil Cerrado Mineiro')).toEqual({
    ...before,
    name: 'Brazil Cerrado Mineiro',
    weight: 4500,
    config: {
      ...before.config,
      rev: 1,
      updated_at: expect.any(Number),
      updated_by: device?.device_id,
    },
  });
  expect(
    (await storedGreenBeans(page)).filter(
      (bean) => bean.config.uuid !== before.config.uuid,
    ),
  ).toEqual(data.GREEN_BEANS.filter((bean) => bean !== before));
});

test('a green bean without a name is not saved', async ({ page }) => {
  const data = createRoastingDataSet();
  await startWithGreenBeans(page, data);

  await greenBeanAction(page, GREEN_BEANS.kenya, 'Edit');
  await textField(page, 'Name').fill(' ');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(
    page.getByRole('dialog', { name: 'Edit green bean' }),
  ).toBeVisible();
  await closeBeanPage(page);
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Yes' })
    .click();
  await dialogsClosed(page);
  expect(await storedGreenBeans(page)).toEqual(data.GREEN_BEANS);
});

test('closing, the back key and Escape ask before the changes are dropped', async ({
  page,
}) => {
  const data = createRoastingDataSet();
  await startWithGreenBeans(page, data);
  const leave = [
    () => closeBeanPage(page),
    () => pressHardwareBack(page),
    () => page.keyboard.press('Escape'),
  ];

  for (const way of leave) {
    await greenBeanAction(page, GREEN_BEANS.kenya, 'Edit');
    await textField(page, 'Name').fill('Dropped');
    await way();
    const question = page.getByRole('alertdialog');
    await expect(question).toContainText(DISCARD_QUESTION);
    await question.getByRole('button', { name: 'Yes' }).click();
    await dialogsClosed(page);
    await expect(greenBeanCard(page, GREEN_BEANS.kenya)).toBeVisible();
    await expect(greenBeanCard(page, 'Dropped')).toHaveCount(0);
  }
  expect(await storedGreenBeans(page)).toEqual(data.GREEN_BEANS);
});

test('a long press on a card opens its sheet "More actions"', async ({
  page,
}) => {
  await startWithGreenBeans(page);

  // The sheet opens while the finger is still down and makes the card inert,
  // so the touch ends on the element found before.
  const head = await greenBeanCard(page, GREEN_BEANS.kenya)
    .getByRole('button', { name: new RegExp(`^${GREEN_BEANS.kenya}`) })
    .first()
    .elementHandle();
  await head!.dispatchEvent('touchstart');
  await page.clock.runFor(600);
  await head!.dispatchEvent('touchend');

  await expect(
    page.getByRole('dialog', { name: GREEN_BEANS.kenya }),
  ).toBeVisible();
  await expect(
    page.getByRole('menuitem', { name: 'Edit', exact: true }),
  ).toBeVisible();
});

test('"Details" shows the green bean with its stock first, its roasts and its values', async ({
  page,
}) => {
  await startWithGreenBeans(page);

  await greenBeanAction(page, GREEN_BEANS.brazil, 'Details');
  await expect(page).toHaveURL(/\/home\/profile\/green-beans\/[^/]+$/);
  const detail = page.locator('app-green-bean-detail');
  await expect(
    detail.getByRole('heading', { level: 2, name: GREEN_BEANS.brazil }),
  ).toBeVisible();
  // 300 g and 1200 g were roasted of the 5000 g.
  await expect(detail).toContainText('3,500 g of 5,000 g');
  await expect(detail).toContainText('1,500 g consumed');
  const roasts = detail.getByRole('region', { name: 'Roasts' });
  await expect(roasts.getByRole('button')).toHaveCount(2);
  const notes = detail.getByRole('region', { name: 'Note' });
  await expect(notes).toContainText('Natural\nfrom the cooperative', {
    useInnerText: true,
  });
  await expect(detail.getByRole('region', { name: 'Purchase' })).toContainText(
    '4006381333931',
  );

  // A roast opens its roasted bean.
  await roasts.getByRole('button').first().click();
  await expect(page.getByRole('dialog', { name: 'Bean' })).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 2, name: /Alpha Filter|Gamma Blend/ }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await dialogsClosed(page);

  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page).toHaveURL(/\/home\/profile\/green-beans$/);

  await greenBeanAction(page, GREEN_BEANS.ethiopia, 'Details');
  await expect(
    page.locator('app-green-bean-detail').getByText('No roasts yet'),
  ).toBeVisible();
});
