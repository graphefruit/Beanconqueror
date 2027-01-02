import { expect, type Locator, type Page } from '@playwright/test';

import { BEANS, createBeanDataSet } from './bean-data';
import { BEAN_TEST_NOW, beanCard, openBeansTab } from './beans';
import { seedDatabase } from './seed';

/**
 * Several bags of one coffee on one card: one opened and roasted 10 days ago, one not yet
 * opened from 5 days ago, and an empty one from 20 days ago.
 */

export const COFFEE = 'Kiambu AA';

/** Starts with the list, the card of the bags still closed. */
export async function startWithPacks(page: Page): Promise<void> {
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
}

/** The row of the bag roasted `daysAgo`, which opens its sheet. */
export function bagRow(page: Page, daysAgo: number): Locator {
  return beanCard(page, COFFEE)
    .getByRole('list', { name: `Beans in the group ${COFFEE}` })
    .getByRole('button', {
      name: new RegExp(`^Roasted .*${daysAgo} days old`),
    });
}
