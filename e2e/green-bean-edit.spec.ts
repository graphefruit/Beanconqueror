import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { pressHardwareBack } from './support/back-button';
import { BEANS } from './support/bean-data';
import { dialogsClosed, showTab } from './support/beans';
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
 * Characterization of adding, editing and showing a green bean as it works today: one form with
 * the tabs "General" and "Variety information" for adding and editing, and a detail dialog that
 * also lists the beans roasted from the green bean.
 */

async function openAddGreenBean(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Add green bean' }).click();
  // A trial click waits until the dialog has finished sliding in.
  await page.getByRole('button', { name: 'Save' }).click({ trial: true });
}

test('a green bean is added with the values of its form', async ({ page }) => {
  const data = createRoastingDataSet();
  await startWithGreenBeans(page, data);

  await openAddGreenBean(page);
  await expect(page.getByRole('dialog', { name: 'Add' })).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Add' }),
  ).toBeVisible();
  // Archiving comes with editing only.
  await expect(page.getByRole('checkbox', { name: 'Archive?' })).toHaveCount(0);
  await textField(page, 'Name').fill('Colombia Huila');
  await textField(page, 'Weight').fill('3000');
  await textField(page, 'Cost').fill('40');
  await textField(page, 'Flavour profile').fill('Caramel');
  await page.getByRole('checkbox', { name: 'Decaffeinated' }).click();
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
  await showTab(page.getByRole('tab', { name: 'Variety information' }));
  await page.getByRole('button', { name: 'Save' }).click();

  // The form goes back to the tab with the name.
  await expect(page.getByRole('tab', { name: 'General' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(textField(page, 'Name')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByRole('dialog', { name: 'Add' })).toBeVisible();

  await page.getByRole('button', { name: 'Cancel' }).click();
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
  await expect(page.getByRole('dialog', { name: 'Edit' })).toBeVisible();
  for (const [field, value] of [
    ['Name', GREEN_BEANS.brazil],
    ['Buy date', '30.01.2026'],
    ['Weight', '5000'],
    ['Cost', '45'],
    ['Flavour profile', 'Nutty'],
    ['Cupping points', '86'],
    ['Website', 'https://example.com/brazil'],
    ['EAN / Articlenumber', '4006381333931'],
    ['Notes', 'Natural\nfrom the cooperative'],
  ]) {
    await expect(textField(page, field)).toHaveValue(value);
  }
  // The stars used to stay empty here whatever the rating.
  await expect(
    page
      .locator('green-bean-general-information')
      .getByRole('img', { name: 'Rating: 4 of 5 stars' }),
  ).toBeVisible();
  await expect(
    page.getByRole('checkbox', { name: 'Archive?' }),
  ).not.toBeChecked();
  await expect(page.getByRole('button', { name: 'Add Photo' })).toBeVisible();

  await textField(page, 'Name').fill('Brazil Cerrado Mineiro');
  await textField(page, 'Weight').fill('4500');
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

  await expect(page.getByRole('dialog', { name: 'Edit' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await dialogsClosed(page);
  expect(await storedGreenBeans(page)).toEqual(data.GREEN_BEANS);
});

test('cancelling, the back key and the back button drop the changes without a question', async ({
  page,
}) => {
  const data = createRoastingDataSet();
  await startWithGreenBeans(page, data);
  const leave = [
    () => page.getByRole('button', { name: 'Cancel' }).click(),
    () => pressHardwareBack(page),
    () =>
      page
        .locator('ion-modal')
        .getByRole('button', { name: 'Back', exact: true })
        .click(),
  ];

  for (const way of leave) {
    await greenBeanAction(page, GREEN_BEANS.kenya, 'Edit');
    await textField(page, 'Name').fill('Dropped');
    await way();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await dialogsClosed(page);
    await expect(greenBeanCard(page, GREEN_BEANS.kenya)).toBeVisible();
    await expect(greenBeanCard(page, 'Dropped')).toHaveCount(0);
  }
  expect(await storedGreenBeans(page)).toEqual(data.GREEN_BEANS);
});

test('ticking "Archive?" in the dialog moves the green bean to the archive', async ({
  page,
}) => {
  await startWithGreenBeans(page);

  await greenBeanAction(page, GREEN_BEANS.ethiopia, 'Edit');
  await page.getByRole('checkbox', { name: 'Archive?' }).click();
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

  await expect(page.getByRole('dialog', { name: 'Edit' })).toBeVisible();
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
