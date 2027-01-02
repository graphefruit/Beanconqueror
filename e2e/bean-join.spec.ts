import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { expectNoAxeViolations } from './support/axe';
import { BEANS, createBeanDataSet, ROASTER_NORTH } from './support/bean-data';
import { COFFEE } from './support/bean-packs';
import {
  BEAN_TEST_NOW,
  beanAction,
  beanCard,
  beanCardHead,
  dialogsClosed,
  openBeansTab,
  searchBeans,
  storedBeansNamed,
} from './support/beans';
import { top, waitForAnimations } from './support/layout';
import { seedDatabase } from './support/seed';
import { toast, toastButton } from './support/toast';

/** Putting bags of one coffee on one card, by hand and as the app suggests it. */

const HINT = '1 bean more than once';

/** Each of the named beans as a bag of its own of the coffee, in two ways of writing it. */
async function start(page: Page, same: readonly string[] = []): Promise<void> {
  const data = createBeanDataSet({ now: BEAN_TEST_NOW });
  const decaf = data.BEANS.find((bean) => bean.name === BEANS.small);
  Object.assign(decaf!, { decaffeinated: true });
  const again = data.BEANS.filter((bean) => same.includes(bean.name));
  again.forEach((bean, at) =>
    Object.assign(bean, {
      name: at === 0 ? COFFEE : 'kiambu-aa',
      roaster: ROASTER_NORTH,
    }),
  );
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, data);
  await page.goto('/');
  await openBeansTab(page);
}

const bag = (page: Page, name: string | RegExp) =>
  page.getByRole('checkbox', { name });
const join = (page: Page) =>
  page.getByRole('button', { name: 'Combine', exact: true });

async function openByHand(page: Page): Promise<void> {
  await beanAction(page, BEANS.alpha, 'Combine with another bag');
  await expect(
    page.getByRole('heading', { name: 'Combine bags' }),
  ).toBeFocused();
  await waitForAnimations(page);
}

/** The group each bean of this name is stored with. */
async function groupsOf(page: Page, name: string): Promise<unknown[]> {
  const beans = await storedBeansNamed(page, name);
  return beans.map((bean) =>
    'packGroupId' in bean ? bean.packGroupId : undefined,
  );
}

test('two bags are joined by hand from the sheet of one, and parted again with Undo', async ({
  page,
}) => {
  await start(page);
  await openByHand(page);
  await expect(join(page)).toBeDisabled();
  await expectNoAxeViolations(page);

  await page.getByRole('searchbox', { name: 'Search beans' }).fill('eta');
  await expect(bag(page, new RegExp(`^${BEANS.frozen}`))).toBeVisible();
  await expect(bag(page, new RegExp(`^${BEANS.small}`))).toHaveCount(0);
  await bag(page, new RegExp(`^${BEANS.frozen}`)).click();
  await join(page).click();

  const message = '2 bags combined';
  await expect(toast(page, message)).toBeVisible();
  await dialogsClosed(page);
  const [group] = await groupsOf(page, BEANS.alpha);
  expect(group).toBeTruthy();
  expect(await groupsOf(page, BEANS.frozen)).toEqual([group]);
  await expect(beanCardHead(page, BEANS.alpha)).toBeFocused();

  await toastButton(page, message, 'Undo').click();
  await expect.poll(() => groupsOf(page, BEANS.frozen)).toEqual(['']);
  expect(await groupsOf(page, BEANS.alpha)).toEqual(['']);
  await expect(page.getByRole('heading', { name: 'Beans' })).toBeFocused();
});

for (const { width, height, textSize } of [
  { width: 390, height: 844, textSize: '100%' },
  { width: 320, height: 568, textSize: '100%' },
  { width: 320, height: 568, textSize: '200%' },
] as const) {
  test.describe(`at ${width} with text of ${textSize}`, () => {
    test.use({ viewport: { width, height }, textSize });

    test('what differs is said without moving the bag that was ticked', async ({
      page,
    }) => {
      await start(page);
      await openByHand(page);
      const row = bag(page, new RegExp(`^${BEANS.small}`));
      await row.scrollIntoViewIfNeeded();
      const before = await top(row);

      // At its upper edge, which the note below the list does not reach.
      await row.click({ position: { x: 20, y: 10 } });

      await expect(page.getByText('Different: Decaffeinated')).toBeVisible();
      await expect(row).toBeChecked();
      expect(Math.abs((await top(row)) - before)).toBeLessThanOrEqual(1);
      await expect(join(page)).toBeInViewport();
    });
  });
}

test('beans of the same name that contradict each other are not suggested', async ({
  page,
}) => {
  // One of them is decaf.
  await start(page, [BEANS.alpha, BEANS.small]);
  await expect(beanCard(page, COFFEE)).toBeVisible();
  await expect(page.getByRole('button', { name: HINT })).toHaveCount(0);
});

test('a suggestion is answered with one save and comes back with Undo', async ({
  page,
}) => {
  await start(page, [BEANS.alpha, BEANS.overused]);
  const hint = page.getByRole('button', { name: HINT });
  await hint.click();
  await expect(
    page.getByRole('heading', {
      name: 'These beans have the same name',
    }),
  ).toBeFocused();
  const bags = page.getByRole('checkbox');
  await expect(bags).toHaveCount(2);
  await expect(bags.first()).toBeChecked();
  await expectNoAxeViolations(page);

  await bags.first().click();
  await expect(join(page)).toBeDisabled();
  await bags.first().click();
  await join(page).click();

  const message = '2 bags combined';
  await expect(toast(page, message)).toBeVisible();
  await dialogsClosed(page);
  await expect(hint).toHaveCount(0);
  await expect(beanCard(page, COFFEE)).toHaveCount(1);
  await expect(beanCardHead(page, COFFEE)).toBeFocused();
  // Each bag keeps its own name.
  expect(await storedBeansNamed(page, 'kiambu-aa')).toHaveLength(1);

  await toastButton(page, message, 'Undo').click();
  await expect(hint).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Beans' })).toBeFocused();
});

test('a declined suggestion stays away after a new start, unless that is undone', async ({
  page,
}) => {
  await start(page, [BEANS.alpha, BEANS.overused]);
  const hint = page.getByRole('button', { name: HINT });
  const decline = async () => {
    await hint.click();
    await page.getByRole('button', { name: "Don't suggest" }).click();
    await expect(toast(page, "Won't be suggested again")).toBeVisible();
    await dialogsClosed(page);
    await expect(hint).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Beans' })).toBeFocused();
  };
  await decline();
  await toastButton(page, "Won't be suggested again", 'Undo').click();
  await expect(hint).toBeVisible();

  await decline();
  await page.reload();
  await openBeansTab(page);
  await expect(beanCard(page, COFFEE)).toBeVisible();
  await expect(hint).toHaveCount(0);
});

test('the line about them is put aside until the app starts again, and is no part of a search', async ({
  page,
}) => {
  await start(page, [BEANS.alpha, BEANS.overused]);
  const hint = page.getByRole('button', { name: HINT });
  await expect(hint).toBeVisible();
  await searchBeans(page, 'kiambu');
  await expect(hint).toHaveCount(0);
  await searchBeans(page, '');
  await expect(hint).toBeVisible();

  await page
    .getByRole('button', { name: 'Hide the hint about beans of the same name' })
    .click();
  await expect(hint).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Beans' })).toBeFocused();

  await page.reload();
  await openBeansTab(page);
  await expect(hint).toBeVisible();
});
