import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { expectScreenContract } from './support/a11y-contract';
import { setDarkTheme } from './support/axe';
import { BEANS } from './support/bean-data';
import {
  beanField,
  closeBeanPage,
  openBeanChooser,
  startWithBeans,
} from './support/beans';
import { BEAN_CHOOSER, brewBean } from './support/brew-form';

/**
 * The beans of a brew in their sheet, with what a screen reader and a keyboard find in it. The
 * chooser of the form of today has tests of its own (`a11y-bean-filter.spec.ts`).
 */

const HEADING = 'Choose bean';

const row = (page: Page, name: string) =>
  page.getByRole('radio', { name: new RegExp(`^${name}, `) });
const frozen = (page: Page) =>
  page.getByRole('button', { name: /^Frozen, \d+ beans?$/ });
const filterKey = (page: Page) =>
  page.getByRole('button', { name: /^Sort and filter, sorted by / });
const isClosed = (page: Page) =>
  expect(page.locator(BEAN_CHOOSER)).toHaveCount(0);

for (const dark of [false, true]) {
  test(`the sheet keeps the contract of a screen, ${dark ? 'dark' : 'light'}`, async ({
    page,
  }) => {
    await startWithBeans(page);
    await setDarkTheme(page, dark);
    await openBeanChooser(page);

    await expect(page.getByRole('dialog', { name: HEADING })).toBeVisible();
    await expect(
      page.getByRole('radiogroup', { name: 'In stock' }),
    ).toHaveCount(1);
    await expectScreenContract(page, { heading: HEADING });

    await expect(frozen(page)).toHaveAttribute('aria-expanded', 'false');
    await frozen(page).click();
    await expect(frozen(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(row(page, BEANS.frozen)).toBeInViewport();
    await expectScreenContract(page, { heading: HEADING });

    await filterKey(page).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Sort and filter' }),
    ).toBeVisible();
    await expectScreenContract(page, { heading: 'Sort and filter' });
  });
}

test('the arrow keys read the beans, Enter takes one and the focus goes back', async ({
  page,
}) => {
  await startWithBeans(page);
  await openBeanChooser(page);
  await page.keyboard.press('Escape');
  await isClosed(page);

  await brewBean(page).focus();
  await page.keyboard.press('Enter');
  const chosen = page.getByRole('radio', { checked: true });
  await chosen.focus();
  await page.keyboard.press('End');
  const last = page
    .getByRole('radiogroup', { name: 'In stock' })
    .getByRole('radio')
    .last();
  await expect(last).toBeFocused();
  await expect(chosen).not.toBeFocused();
  const [name] = (await last.getAttribute('aria-label'))!.split(',');
  await page.keyboard.press('Enter');

  await isClosed(page);
  await expect(brewBean(page)).toHaveAccessibleName(new RegExp(name));
  await expect(brewBean(page)).toBeFocused();
});

test('a search finds frozen beans, too, and folds them again', async ({
  page,
}) => {
  await startWithBeans(page);
  await openBeanChooser(page);

  await page.getByRole('searchbox', { name: 'Search beans' }).fill('frost');
  await expect(row(page, BEANS.frozen)).toBeVisible();
  await expect(row(page, BEANS.alpha)).toHaveCount(0);
  // In the sheet: the live region beside it says the same for a while.
  await expect(
    page.locator(BEAN_CHOOSER).getByText(/^1 of \d+ beans$/),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(row(page, BEANS.alpha)).toBeVisible();
  await expect(frozen(page)).toHaveAttribute('aria-expanded', 'false');
});

test('sort and filter hold for all groups and can be taken back', async ({
  page,
}) => {
  await startWithBeans(page);
  await openBeanChooser(page);

  await filterKey(page).click();
  await page.getByRole('checkbox', { name: 'Only favourites, 1' }).click();
  for (const knob of ['from', 'to']) {
    await expect(
      page.getByRole('slider', { name: `Rating, ${knob}` }),
    ).toHaveAttribute('aria-valuetext', /^\d/);
  }
  await page.getByRole('button', { name: /^Show 1 bean$/ }).click();

  await expect(row(page, BEANS.alpha)).toBeVisible();
  await expect(page.getByRole('radio')).toHaveCount(1);
  await expect(frozen(page)).toHaveCount(0);
  await expect(filterKey(page)).toBeFocused();
  await expect(filterKey(page)).toHaveAccessibleName(/1 filter set$/);

  // It is as high as a finger needs, also here at the edge of what scrolls.
  const chip = page.getByRole('button', { name: 'Favourites, remove filter' });
  const { x, y, height } = (await chip.boundingBox())!;
  expect(height).toBeGreaterThanOrEqual(44);
  await page.mouse.click(x + 20, y + 1);
  await expect(row(page, BEANS.ethiopia)).toBeVisible();
  await expect(filterKey(page)).toBeFocused();
});

test('degree and days of the roast have a sheet of their own', async ({
  page,
}) => {
  await startWithBeans(page);
  await openBeanChooser(page);
  await filterKey(page).click();

  await page.getByRole('button', { name: 'Roast, All' }).click();

  await expect(page.getByRole('dialog', { name: 'Roast' })).toBeVisible();
  await expect(
    page.getByRole('slider', { name: 'Degree of roast, from' }),
  ).toBeVisible();
  await expectScreenContract(page, { heading: 'Roast' });
  await page.getByRole('button', { name: 'Today' }).first().click();
  await page.getByRole('button', { name: 'Done', exact: true }).click();

  await expect(
    page.getByRole('button', { name: /^Roast, Roasted from / }),
  ).toBeVisible();
});

test('another bean joins the brew from the foot of the sheet', async ({
  page,
}) => {
  await startWithBeans(page);
  await openBeanChooser(page);
  const chosen = page.getByRole('radio', { checked: true });
  const [first] = (await chosen.getAttribute('aria-label'))!.split(',');

  await page
    .getByRole('button', { name: 'Add another bean', exact: true })
    .click();

  await expect(
    page.getByRole('heading', { level: 1, name: 'Add another bean' }),
  ).toBeVisible();
  await expectScreenContract(page, { heading: 'Add another bean' });
  const other = page.getByRole('button', { name: / add$/ }).first();
  const second = (await other.innerText()).split('\n')[0].trim();
  await other.click();

  // It stays open, now with both of them.
  await expect(
    page.getByRole('heading', { level: 1, name: 'Beans' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: `Swap ${second}` }),
  ).toBeVisible();
  await expectScreenContract(page, { heading: 'Beans' });
  await page.getByRole('button', { name: 'Done', exact: true }).click();

  await isClosed(page);
  await expect(brewBean(page)).toHaveAccessibleName(new RegExp(first));
  await expect(
    page.getByRole('button', { name: new RegExp(second) }),
  ).toBeVisible();
});

test('a bean that is added in the sheet is that of the brew at once', async ({
  page,
}) => {
  await startWithBeans(page);
  await openBeanChooser(page);
  const add = page.getByRole('button', {
    name: 'New bean',
    exact: true,
  });

  await add.click();
  await closeBeanPage(page);
  await expect(add).toBeFocused();

  await add.click();
  await beanField(page, 'Name').fill('Fresh from the roaster');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await isClosed(page);
  await expect(brewBean(page)).toHaveAccessibleName(/Fresh from the roaster/);
});
