import { expect, type Locator, type Page } from '@playwright/test';

import { seedDatabase } from './seed';
import { createStatisticDataSet, STATISTIC_MILLS } from './statistics';
import type { SyntheticBean, SyntheticDataSet } from './synthetic-data';

/**
 * Data and helpers for Unwrapped, the review of the year opened from the recap row on Home. The data are
 * those of the statistics page (`support/statistics.ts`), with buying dates for the beans, since
 * Unwrapped takes a bean into a year by its buying or roasting date, a bean frozen into two
 * portions, which counts once, and a brew in November. The clock stands in December 2026, when
 * the app offers Unwrapped for 2026.
 */

/** The time the Unwrapped tests set the browser clock to. */
export const UNWRAPPED_TEST_NOW = new Date('2026-12-05T12:00:00+01:00');

export function createUnwrappedDataSet(): SyntheticDataSet {
  const data = createStatisticDataSet();
  const [sumatra, kenya, colombia, brazil] = data.BEANS;
  const information = (
    bean: SyntheticBean,
    values: Partial<SyntheticBean['bean_information'][number]>,
  ) => [{ ...bean.bean_information[0], ...values }];

  // Roasted in 2025: not part of 2026.
  const oldBean = { ...sumatra, roastingDate: '2025-05-01T12:00:00.000Z' };
  const kenya2026 = {
    ...kenya,
    bean_information: information(kenya, { variety: 'SL28, SL34' }),
  };
  // A date without a time names its year itself.
  const colombia2026 = {
    ...colombia,
    buyDate: '2026-01-20',
    bean_information: information(colombia, { variety: 'Caturra' }),
  };
  const brazil2026 = {
    ...brazil,
    buyDate: '2026-03-05T12:00:00.000Z',
    bean_information: information(brazil, {
      processing: 'Natural; Anaerobic',
    }),
  };
  // Two portions of one frozen bag: one bean, its weight and price added up.
  const portion = (
    index: number,
    weight: number,
    cost: number,
  ): SyntheticBean => ({
    ...kenya,
    name: 'Kenya Peaberry',
    buyDate: '2026-04-01T12:00:00.000Z',
    weight,
    cost,
    rating: 0,
    frozenDate: '2026-04-02T12:00:00.000Z',
    frozenId: `F${index}`,
    frozenGroupId: 'frozen-group-1',
    bean_information: information(kenya, { variety: 'SL28' }),
    config: {
      ...kenya.config,
      uuid: `bean-0000-4000-8000-unwr0000000${index}`,
    },
  });

  const lastBrew = data.BREWS[data.BREWS.length - 1];
  const hand = data.MILL.find((mill) => mill.name === STATISTIC_MILLS.hand);
  const november = Math.floor(
    new Date('2026-11-20T08:00:00Z').getTime() / 1000,
  );
  return {
    ...data,
    BEANS: [
      oldBean,
      kenya2026,
      colombia2026,
      brazil2026,
      portion(1, 100, 10),
      portion(2, 150, 20),
    ],
    BREWS: [
      ...data.BREWS,
      {
        ...lastBrew,
        bean: kenya.config.uuid,
        mill: hand?.config.uuid ?? lastBrew.mill,
        grind_weight: 20,
        brew_quantity: 320,
        rating: 0,
        config: {
          ...lastBrew.config,
          uuid: 'brew-0000-4000-8000-unwr00000001',
          unix_timestamp: november,
          created_at: november * 1000,
        },
      },
    ],
  };
}

/** Starts the app with the Unwrapped data on Home. */
export async function startWithUnwrapped(
  page: Page,
  data: SyntheticDataSet = createUnwrappedDataSet(),
): Promise<void> {
  await page.clock.install({ time: UNWRAPPED_TEST_NOW });
  await seedDatabase(page, data);
  await page.goto('/');
}

export function unwrappedButton(page: Page): Locator {
  return page.getByRole('button', { name: /^Unwrap your year!/ });
}

/** "×" at the end of the recap row. */
export function hideRecapButton(page: Page): Locator {
  return page.getByRole('button', { name: 'Hide recap', exact: true });
}

export function unwrapped(page: Page): Locator {
  return page.locator('app-unwrapped-modal');
}

/** Opens Unwrapped from Home and waits for its first slide. */
export async function openUnwrapped(page: Page): Promise<void> {
  await unwrappedButton(page).click();
  await expect(slides(page).first().getByRole('heading')).toBeVisible();
}

export function slides(page: Page): Locator {
  return unwrapped(page).locator('swiper-slide');
}

/** The texts of a slide, one per line of the slide, in the order of the page. */
export async function slideTexts(slide: Locator): Promise<string[]> {
  return slide.evaluate((element) => {
    const lines: string[] = [];
    const leaves = element.querySelectorAll(
      'h1, h2, p, .highlight, .sub-highlight, .label-container, .count-container, .no-data-banner, .summary-row > span:first-child, ion-button',
    );
    for (const leaf of Array.from(leaves)) {
      const line = (leaf.textContent ?? '').replace(/\s+/g, ' ').trim();
      if (line) {
        lines.push(line);
      }
    }
    return lines;
  });
}
