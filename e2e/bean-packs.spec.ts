import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { BEANS, createBeanDataSet } from './support/bean-data';
import {
  BEAN_TEST_NOW,
  beanCard,
  beanCardHead,
  dialogsClosed,
  openBeansTab,
  storedBeansNamed,
} from './support/beans';
import { expectBrewFormOpen } from './support/brew-form';
import { seedDatabase } from './support/seed';
import { toast, toastButton } from './support/toast';

/**
 * Several bags of one coffee on one card: one opened and roasted 10 days ago, one not yet
 * opened from 5 days ago, and an empty one from 20 days ago.
 */

const COFFEE = 'Kiambu AA';

/** The roast date of a bag as its row names it. */
function roasted(daysAgo: number): string {
  const day = new Date(BEAN_TEST_NOW.getTime() - daysAgo * 86_400_000);
  const month = day.toLocaleString('en-US', { month: 'short' });
  return `${month} ${day.getDate()}`;
}

async function startWithPacks(page: Page): Promise<void> {
  const data = createBeanDataSet({ now: BEAN_TEST_NOW });
  for (const bean of data.BEANS) {
    if (
      [BEANS.alpha, BEANS.small, BEANS.overused].includes(bean.name as never)
    ) {
      Object.assign(bean, { name: COFFEE, packGroupId: 'kiambu' });
    }
  }
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, data);
  await page.goto('/');
  await openBeansTab(page);
  await expect(beanCard(page, COFFEE)).toHaveCount(1);
  await beanCardHead(page, COFFEE).click();
}

/** The row of the bag roasted `daysAgo`, which opens its sheet. */
function bagRow(page: Page, daysAgo: number) {
  return beanCard(page, COFFEE)
    .getByRole('list', { name: `Beans in the group ${COFFEE}` })
    .getByRole('button', {
      name: new RegExp(`^Roasted .*${daysAgo} days old`),
    });
}

/** How many of the bags are in a group. */
async function grouped(page: Page): Promise<number> {
  const bags = await storedBeansNamed(page, COFFEE);
  return bags.filter((bag) => 'packGroupId' in bag && bag.packGroupId).length;
}

test('the bags of one coffee share a card, and each is brewed with from its row', async ({
  page,
}) => {
  await startWithPacks(page);
  const card = beanCard(page, COFFEE);

  await expect(beanCardHead(page, COFFEE)).toHaveAccessibleName(
    /3 bags, 233.5 grams in all, opened/,
  );
  await expect(card.getByRole('listitem')).toHaveCount(3);
  await expect(bagRow(page, 10)).toBeVisible();
  await card
    .getByRole('button', { name: /^Brew, Roasted / })
    .first()
    .click();
  await expectBrewFormOpen(page);
});

test('an empty bag is archived from its row by its roast date, and the card of the others stays', async ({
  page,
}) => {
  await startWithPacks(page);
  const card = beanCard(page, COFFEE);

  await card.getByRole('button', { name: /^Archive, Roasted / }).click();
  await page.getByRole('button', { name: 'Archive', exact: true }).click();

  const message = `Bag of ${roasted(20)} archived`;
  await expect(toast(page, message)).toBeVisible();
  await dialogsClosed(page);
  await expect(card.getByRole('listitem')).toHaveCount(2);
  await expect(beanCardHead(page, COFFEE)).toBeFocused();

  await toastButton(page, message, 'Undo').click();
  await expect(card.getByRole('listitem')).toHaveCount(3);
  await expect(page.getByRole('heading', { name: 'Beans' })).toBeFocused();
});

test('a bag is taken off the card and put back', async ({ page }) => {
  await startWithPacks(page);

  await bagRow(page, 5).click();
  await page.getByRole('menuitem', { name: 'Take off the card' }).click();

  const message = 'Bag is now on its own';
  await expect(toast(page, message)).toBeVisible();
  await dialogsClosed(page);
  await expect.poll(() => grouped(page)).toBe(2);
  await expect(beanCard(page, COFFEE)).toHaveCount(2);
  await expect(
    beanCard(page, COFFEE)
      .filter({ hasNotText: 'bags' })
      .getByRole('button', { name: new RegExp(`^${COFFEE} ?,`) }),
  ).toBeFocused();

  await toastButton(page, message, 'Undo').click();
  await expect.poll(() => grouped(page)).toBe(3);
  await expect(beanCard(page, COFFEE)).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'Beans' })).toBeFocused();
});

test('the bags are separated from the sheet of the card and put back', async ({
  page,
}) => {
  await startWithPacks(page);

  await beanCard(page, COFFEE)
    .getByRole('button', { name: /^More actions for / })
    .click();
  await page.getByRole('menuitem', { name: 'Separate bags' }).click();

  const message = '3 bags separated';
  await expect(toast(page, message)).toBeVisible();
  await dialogsClosed(page);
  await expect.poll(() => grouped(page)).toBe(0);
  await expect(beanCard(page, COFFEE)).toHaveCount(3);
  await expect(
    page.getByRole('button', {
      name: new RegExp(`^${COFFEE} ?,.*10 days old`),
    }),
  ).toBeFocused();

  await toastButton(page, message, 'Undo').click();
  await expect.poll(() => grouped(page)).toBe(3);
  await expect(beanCard(page, COFFEE)).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'Beans' })).toBeFocused();
});
