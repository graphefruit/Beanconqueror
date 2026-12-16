import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { pressHardwareBack } from './support/back-button';
import { BEANS } from './support/bean-data';
import { closeBeanPage, dialogsClosed, showTab } from './support/beans';
import {
  createRoastingDataSet,
  GREEN_BEANS,
  greenBeanAction,
  greenBeanCard,
  greenBeanNames,
  greenBeanSegment,
  startWithGreenBeans,
  storedGreenBean,
  storedGreenBeans,
  textField,
} from './support/roasting';
import { readStoredValue } from './support/stored-values';
import { toast } from './support/toast';

/**
 * Adding, editing and showing a green bean: the bean page with the fields of a green bean for
 * adding and editing, and a detail dialog that also lists the beans roasted from the green bean.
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
    page.getByRole('dialog', { name: 'Add green coffee' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Add green coffee' }),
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
  expect(await greenBeanNames(page)).toEqual([
    GREEN_BEANS.brazil,
    'Colombia Huila',
    GREEN_BEANS.ethiopia,
    GREEN_BEANS.kenya,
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
    page.getByRole('dialog', { name: 'Add green coffee' }),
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
    page.getByRole('dialog', { name: 'Edit green coffee' }),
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
  await expect(page.getByText('Stock', { exact: true })).toBeVisible();
  await openMoreFields(page);
  await expect(page.getByRole('switch', { name: 'Archive' })).not.toBeChecked();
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
    page.getByRole('dialog', { name: 'Edit green coffee' }),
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

test('switching on "Archive" in "More fields" moves the green bean to the archive', async ({
  page,
}) => {
  await startWithGreenBeans(page);

  await greenBeanAction(page, GREEN_BEANS.ethiopia, 'Edit');
  await openMoreFields(page);
  await page.getByRole('switch', { name: 'Archive' }).click();
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(toast(page, 'Green bean edited')).toBeVisible();
  await dialogsClosed(page);
  expect(await greenBeanNames(page)).toEqual([
    GREEN_BEANS.brazil,
    GREEN_BEANS.kenya,
  ]);
  expect((await storedGreenBean(page, GREEN_BEANS.ethiopia))?.finished).toBe(
    true,
  );
  await showTab(greenBeanSegment(page, 'Archive'));
  expect(await greenBeanNames(page)).toEqual([
    GREEN_BEANS.ethiopia,
    GREEN_BEANS.sumatra,
  ]);
});

test('a long press on a card opens the green bean for editing', async ({
  page,
}) => {
  await startWithGreenBeans(page);

  // The edit dialog opens while the finger is still down and hides the card
  // from locators, so the touch ends on the element found before.
  const card = await greenBeanCard(page, GREEN_BEANS.kenya)
    .locator('ion-card')
    .elementHandle();
  await card!.dispatchEvent('touchstart');
  await page.clock.runFor(600);
  await card!.dispatchEvent('touchend');

  await expect(
    page.getByRole('dialog', { name: 'Edit green coffee' }),
  ).toBeVisible();
  await expect(textField(page, 'Name')).toHaveValue(GREEN_BEANS.kenya);
});

test('a tap on a card and "Details" show the green bean and its roasts', async ({
  page,
}) => {
  await startWithGreenBeans(page);
  const details = page.getByRole('dialog', { name: 'Green bean details' });
  // Ionic puts the content of a dialog into it through a slot, so it is found by element.
  const content = page.locator('app-green-bean-detail');

  for (const open of [
    () => greenBeanCard(page, GREEN_BEANS.brazil).locator('ion-card').click(),
    () => greenBeanAction(page, GREEN_BEANS.brazil, 'Details'),
  ]) {
    await open();
    await expect(details).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Green bean details' }),
    ).toBeVisible();
    const tabs = content.getByRole('tab');
    await expect(tabs).toHaveCount(3);
    for (const [i, name] of [
      'General',
      'Variety information',
      'Roasts',
    ].entries()) {
      await expect(tabs.nth(i)).toHaveAccessibleName(name);
    }
    await expect(content.getByRole('tabpanel')).toHaveAccessibleName('General');
    await expect(content.getByRole('tabpanel')).toMatchAriaSnapshot(`
      - text: "Name: Brazil Cerrado Buy date: 30.01.2026"
      - heading "More information" [level=2]
      - text: "Weight: 5000 Cost: 45 Flavour profile: Nutty Cupping points: 86"
      - checkbox "Decaffeinated:" [disabled]
      - text: "Website: https://example.com/brazil EAN / Articlenumber: 4006381333931"
      - checkbox "Archive?:" [disabled]
      - text: "Notes?: Natural from the cooperative"
    `);
    await expect(content.locator('pre')).toHaveText(
      'Natural\nfrom the cooperative',
      { useInnerText: true },
    );
    await page.getByRole('button', { name: 'Cancel' }).click();
    await dialogsClosed(page);
  }

  await greenBeanAction(page, GREEN_BEANS.brazil, 'Details');
  await showTab(content.getByRole('tab', { name: 'Roasts' }));
  // The roasted beans as cards of the bean list, without their menu.
  const roasts = content.locator('bean-information');
  await expect(roasts).toHaveCount(2);
  await expect(roasts.nth(0)).toContainText(BEANS.alpha);
  await expect(roasts.nth(1)).toContainText(BEANS.blend);
  await expect(
    content.getByRole('button', { name: /^More actions for / }),
  ).toHaveCount(0);
  await page
    .locator('ion-modal')
    .getByRole('button', { name: 'Back', exact: true })
    .click();
  await dialogsClosed(page);

  await greenBeanAction(page, GREEN_BEANS.ethiopia, 'Details');
  await showTab(content.getByRole('tab', { name: 'Roasts' }));
  await expect(content.getByText('No roasts yet')).toBeVisible();
});
