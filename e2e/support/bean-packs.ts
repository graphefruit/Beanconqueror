import { expect, type Locator, type Page } from '@playwright/test';

import { BEANS, createBeanDataSet } from './bean-data';
import { BEAN_TEST_NOW, beanCard, beanCardHead, openBeansTab } from './beans';
import { seedDatabase } from './seed';

/**
 * Several bags of one coffee on one card: one opened and roasted 10 days ago, one not yet
 * opened from 5 days ago, and an empty one from 20 days ago.
 */

export const COFFEE = 'Kiambu AA';

/** Also one in the archive, and one of which 10 g were left open when it was frozen in portions. */
const MORE = [BEANS.archived, BEANS.portion, BEANS.portionSource];

/** Starts with the list, the card of the bags still closed; `more` with five bags. */
export async function startWithPacks(
  page: Page,
  { more = false } = {},
): Promise<void> {
  const data = createBeanDataSet({ now: BEAN_TEST_NOW });
  for (const bean of data.BEANS) {
    if (
      [
        BEANS.alpha,
        BEANS.small,
        BEANS.overused,
        ...(more ? MORE : []),
      ].includes(bean.name as never)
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

/** The page of all bags of the coffee, over the list or beside it. */
export function bagsPage(page: Page): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return page.locator('app-bean-packs');
}

/** Opens the card of the coffee and from it that page, or by the quiet row `way` a part of it. */
export async function openBagsPage(
  page: Page,
  way: string | RegExp = 'All details',
): Promise<Locator> {
  await beanCardHead(page, COFFEE).click();
  await beanCard(page, COFFEE)
    .getByRole('button', { name: way, exact: typeof way === 'string' })
    .click();
  const shown = bagsPage(page);
  await expect(shown.getByRole('heading', { name: COFFEE })).toBeVisible();
  return shown;
}
