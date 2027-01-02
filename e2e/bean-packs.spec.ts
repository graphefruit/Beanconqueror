import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { bagRow, COFFEE, startWithPacks } from './support/bean-packs';
import {
  BEAN_TEST_NOW,
  beanCard,
  beanCardHead,
  dialogsClosed,
  storedBeansNamed,
} from './support/beans';
import { expectBrewFormOpen } from './support/brew-form';
import { toast, toastButton } from './support/toast';

/** The roast date of a bag as its row names it. */
function roasted(daysAgo: number): string {
  const day = new Date(BEAN_TEST_NOW.getTime() - daysAgo * 86_400_000);
  const month = day.toLocaleString('en-US', { month: 'short' });
  return `${month} ${day.getDate()}`;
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
  await beanCardHead(page, COFFEE).click();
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
  await beanCardHead(page, COFFEE).click();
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
  await beanCardHead(page, COFFEE).click();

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
  await beanCardHead(page, COFFEE).click();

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

test('one heart goes to all bags of a coffee in stock and leaves the archived ones as they are', async ({
  page,
}) => {
  await startWithPacks(page, { more: true });
  const hearts = async () =>
    (await storedBeansNamed(page, COFFEE)).map(({ finished, favourite }) => ({
      archived: finished,
      favourite,
    }));
  const before = await hearts();
  const heart = beanCard(page, COFFEE).getByRole('button', {
    name: `Favourite, ${COFFEE}`,
  });
  const isFull = (await heart.first().getAttribute('aria-pressed')) === 'true';

  await heart.first().click();
  await expect.poll(hearts).toEqual(
    before.map(({ archived, favourite }) => ({
      archived,
      favourite: archived ? favourite : !isFull,
    })),
  );
  await expect(heart.first()).toHaveAttribute('aria-pressed', String(!isFull));
});
