import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { BEANS } from './support/bean-data';
import {
  beanCard,
  beanCardHead,
  dialogsClosed,
  openAddBean,
  openBeansTab,
  startWithBeans,
} from './support/beans';
import { startWithSkippedFirstRun } from './support/first-run';
import { openFromProfile } from './support/profile';
import { readStoredValue } from './support/stored-values';
import { mainTabName } from './support/texts';

/**
 * Profile › Fields › Beans chooses the fields of the bean form and the
 * values of the bean card, at most six. Each switch is stored at once and
 * stays after a restart.
 */

type Setting = 'bean_manage_parameters' | 'bean_visible_list_view_parameters';

async function stored(
  page: Page,
  setting: Setting,
): Promise<Record<string, boolean> | undefined> {
  const [settings] =
    (await readStoredValue<Record<Setting, Record<string, boolean>>[]>(
      page,
      'SETTINGS',
    )) ?? [];
  return settings?.[setting];
}

function field(page: Page, name: string) {
  return page.getByRole('switch', { name: new RegExp(`^${name}`) });
}

async function openBeanFields(
  page: Page,
  entry: 'In the form' | 'On the card',
): Promise<void> {
  await openFromProfile(page, 'Bean fields');
  await expect(page).toHaveURL(/\/home\/profile\/fields$/);
  await page.getByRole('button', { name: new RegExp(`^${entry}`) }).click();
  await expect(page.getByRole('switch').first()).toBeVisible();
}

/** Opens the fields off, collapsed below those on. */
async function showFieldsOff(page: Page): Promise<void> {
  const collapsed = page.getByRole('button', {
    name: /^(Not in the form|Never on the card)/,
  });
  await collapsed.click();
  await expect(collapsed).toHaveAttribute('aria-expanded', 'true');
}

test('a field switched on in the bean form is stored and shown there', async ({
  page,
}) => {
  await startWithSkippedFirstRun(page);
  await openBeanFields(page, 'In the form');

  // What a bean needs is always in the form: no switch.
  for (const name of ['Name', 'Roaster', 'Roast date']) {
    await expect(field(page, name)).toHaveCount(0);
  }
  await expect(page.getByText('always', { exact: true })).toHaveCount(4);
  await expect(field(page, 'Buy date')).toHaveCount(0);
  await showFieldsOff(page);
  await expect(field(page, 'Bag open date')).toHaveCount(1);
  await page.getByRole('searchbox').fill('xyz');
  await expect(
    page.getByRole('status').filter({ hasText: 'No field found for “xyz”.' }),
  ).toBeVisible();
  await page.getByRole('searchbox').fill('buy');
  await expect(field(page, 'Bag open date')).toHaveCount(0);
  await field(page, 'Buy date').click();
  await expect(field(page, 'Buy date')).toBeChecked();
  await expect
    .poll(async () => (await stored(page, 'bean_manage_parameters'))?.buyDate)
    .toBe(true);

  await page.getByRole('tab', { name: mainTabName('Beans') }).click();
  await openAddBean(page);
  await expect(
    page
      .getByRole('tabpanel', { name: 'General' })
      .getByText('Buy date', { exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await dialogsClosed(page);

  await page.reload();
  await openBeanFields(page, 'In the form');
  await expect(field(page, 'Buy date')).toBeChecked();
});

test('the card takes at most six values, a value of the variety with the variety', async ({
  page,
}) => {
  await startWithSkippedFirstRun(page);
  await openBeanFields(page, 'On the card');

  // Out of the box the card holds more than six values: those off are locked.
  await expect(
    page.getByText(/^9 on the card; it shows the first 6/),
  ).toBeVisible();
  await showFieldsOff(page);
  await expect(page.getByText(/^The card is full/)).toBeVisible();
  await expect(field(page, 'Country')).toBeDisabled();

  // Four values off make room for one. Still full, the card locks the
  // first among the values off: the focus goes to their head.
  await field(page, 'Bean mix$').click();
  await expect(field(page, 'Bean mix$')).not.toBeChecked();
  await expect(
    page.getByRole('button', { name: /^Never on the card/ }),
  ).toBeFocused();
  for (const name of ['Cost', 'Flavour profile', 'Rating']) {
    await field(page, `${name}$`).click();
    await expect(field(page, `${name}$`)).not.toBeChecked();
  }
  // With room on the card, the focus moves with the switch.
  await expect(field(page, 'Rating$')).toBeFocused();
  await expect(page.getByText(/^The card is full/)).toHaveCount(0);
  await field(page, 'Country').focus();
  await page.keyboard.press('Space');
  await expect(field(page, 'Country')).toBeChecked();
  await expect(field(page, 'Country')).toBeFocused();
  await expect
    .poll(async () => stored(page, 'bean_visible_list_view_parameters'))
    .toMatchObject({ bean_information: true, country: true, cost: false });
  // The form keeps its own choice.
  expect((await stored(page, 'bean_manage_parameters'))?.bean_information).toBe(
    false,
  );
});

test('the bean card shows only the values chosen for it @date', async ({
  page,
}) => {
  await startWithBeans(page);
  await expect(beanCardHead(page, BEANS.alpha)).toHaveAccessibleName(
    /, Bean age 10 Days$/,
  );

  // The gear of the bean list leads to the fields as well.
  await page
    .getByRole('banner')
    .getByRole('link', { name: 'Fields', exact: true })
    .filter({ visible: true })
    .click();
  await expect(page).toHaveURL(/\/home\/beans\/fields$/);
  await page.getByRole('button', { name: /^On the card/ }).click();
  await field(page, 'Bean age').click();
  // Off, it goes to the values never on the card, which are collapsed; the
  // focus goes to them.
  await expect(field(page, 'Bean age')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: /^Never on the card · \d+$/ }),
  ).toBeFocused();
  await openBeansTab(page);

  await expect(beanCardHead(page, BEANS.alpha)).not.toHaveAccessibleName(
    /Bean age/,
  );
  await expect(beanCard(page, BEANS.alpha)).not.toContainText('10 Days');
});
