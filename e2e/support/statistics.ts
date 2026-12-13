import { expect, type Locator, type Page } from '@playwright/test';

import { openFromProfile } from './profile';
import { seedDatabase } from './seed';
import {
  generateDataSet,
  type SyntheticBean,
  type SyntheticBeanInformation,
  type SyntheticBrew,
  type SyntheticDataSet,
  type SyntheticMill,
  type SyntheticPreparation,
  type TrackedEntryConfig,
} from './synthetic-data';

/**
 * Data and helpers for the statistics page. Nine brews from May 2025 to the middle of March 2026,
 * two grinders, two preparation methods and four beans, each added in a month of its own, so that
 * every period of the page (all time, this month, last month, this year, custom) shows other
 * numbers. Every time is at noon or near it, far from the start of a day or month in Berlin and in
 * UTC, where the suite runs.
 */

/** The time the statistics tests set the browser clock to. */
export const STATISTIC_TEST_NOW = new Date('2026-03-15T12:00:00+01:00');

export const STATISTIC_MILLS = { hand: 'Hand grinder', electric: 'Electric' };
export const STATISTIC_PREPARATIONS = { v60: 'V60', aeropress: 'AeroPress' };

/** A same-origin picture, so that nothing leaves the app if a screen shows it. */
const PHOTO = '/assets/img/water-presets/empirical-water-spring.png';

const unix = (iso: string) => Math.floor(new Date(iso).getTime() / 1000);

function uuid(kind: string, index: number): string {
  return `${kind}-0000-4000-8000-stat${String(index).padStart(8, '0')}`;
}

export function createStatisticDataSet(): SyntheticDataSet {
  const generated = generateDataSet({
    brews: 1,
    beans: 1,
    endDate: STATISTIC_TEST_NOW,
  });
  const preparationTemplate = generated.PREPARATION.find(
    (entry) => entry.name === 'V60' && !entry.finished,
  );
  const millTemplate = generated.MILL.find((entry) => !entry.finished);
  if (!preparationTemplate || !millTemplate) {
    throw new Error('The generated data has no active V60 or grinder');
  }
  const config = (
    kind: string,
    index: number,
    added: string,
  ): TrackedEntryConfig => {
    const created = unix(added);
    return {
      uuid: uuid(kind, index),
      unix_timestamp: created,
      created_at: created * 1000,
      updated_at: 0,
      rev: 0,
      updated_by: '',
    };
  };

  const mill = (index: number, name: string, added: string): SyntheticMill => ({
    ...millTemplate,
    name,
    note: '',
    finished: false,
    attachments: [],
    config: config('mill', index, added),
  });
  const hand = mill(1, STATISTIC_MILLS.hand, '2025-05-01T12:00:00Z');
  const electric = mill(2, STATISTIC_MILLS.electric, '2026-02-10T12:00:00Z');

  const preparation = (
    index: number,
    name: string,
    added: string,
  ): SyntheticPreparation => ({
    ...preparationTemplate,
    name,
    note: '',
    finished: false,
    attachments: [],
    config: config('prep', index, added),
  });
  const v60 = preparation(
    1,
    STATISTIC_PREPARATIONS.v60,
    '2025-05-01T12:00:00Z',
  );
  const aeropress = preparation(
    2,
    STATISTIC_PREPARATIONS.aeropress,
    '2026-03-02T12:00:00Z',
  );

  const origin = (
    country: string,
    processing: string,
  ): SyntheticBeanInformation => ({
    country,
    region: '',
    farm: '',
    farmer: '',
    elevation: '',
    harvest_time: '',
    variety: '',
    processing,
    certification: '',
    percentage: 100,
    purchasing_price: 0,
    fob_price: 0,
  });
  const bean = (
    index: number,
    name: string,
    added: string,
    values: Partial<SyntheticBean>,
  ): SyntheticBean => ({
    ...generated.BEANS[0],
    name,
    buyDate: '',
    roastingDate: '',
    openDate: '',
    note: '',
    weight: 250,
    finished: false,
    attachments: [],
    beanMix: 'SINGLE_ORIGIN',
    frozenDate: '',
    unfrozenDate: '',
    frozenId: '',
    frozenGroupId: '',
    favourite: false,
    rating: 0,
    config: config('bean', index, added),
    ...values,
  });
  // Spent money goes by the buying date, or by the day added when there is none.
  const sumatra = bean(1, 'Sumatra Old', '2025-05-01T12:00:00Z', {
    roaster: 'Roastery South',
    cost: 20,
    rating: 5,
    finished: true,
    bean_information: [origin('Indonesia', 'Wet-hulled')],
  });
  const kenya = bean(2, 'Kenya AA', '2025-10-01T12:00:00Z', {
    roaster: 'Roastery North',
    buyDate: '2026-02-03T12:00:00.000Z',
    cost: 15,
    rating: 4,
    bean_information: [origin('Kenya', 'Washed')],
  });
  const colombia = bean(3, 'Colombia Huila', '2026-01-20T12:00:00Z', {
    roaster: 'Roastery North',
    cost: 12,
    rating: 3,
    bean_information: [origin('Colombia', 'Washed')],
  });
  // Without a rating of its own: the average of its brews counts.
  const brazil = bean(4, 'Brazil Santos', '2026-03-05T12:00:00Z', {
    roaster: 'Roastery South',
    cost: 9.5,
    attachments: [PHOTO],
    bean_information: [origin('Brazil', 'Natural')],
  });

  const brews: SyntheticBrew[] = [];
  const brew = (
    at: string,
    with_: {
      bean: SyntheticBean;
      mill: SyntheticMill;
      prep: SyntheticPreparation;
    },
    values: Partial<SyntheticBrew>,
  ): void => {
    brews.push({
      ...generated.BREWS[0],
      bean: with_.bean.config.uuid,
      mill: with_.mill.config.uuid,
      method_of_preparation: with_.prep.config.uuid,
      method_of_preparation_tools: [],
      water: '',
      note: '',
      rating: 0,
      grind_weight: 0,
      bean_weight_in: 0,
      brew_beverage_quantity: 0,
      attachments: [],
      favourite: false,
      best_brew: false,
      config: config('brew', brews.length + 1, at),
      ...values,
    });
  };
  const old = { mill: hand, prep: v60 };
  brew(
    '2025-05-20T12:00:00Z',
    { ...old, bean: sumatra },
    {
      grind_weight: 15,
      brew_quantity: 250,
      brew_time: 150,
    },
  );
  brew(
    '2025-11-10T12:00:00Z',
    { ...old, bean: kenya },
    {
      grind_weight: 16,
      brew_quantity: 260,
      brew_time: 160,
    },
  );
  // The beverage quantity counts instead of the water.
  brew(
    '2025-12-20T12:00:00Z',
    { ...old, bean: kenya },
    {
      grind_weight: 17,
      brew_quantity: 270,
      brew_beverage_quantity: 240,
      brew_time: 170,
      rating: 4,
    },
  );
  brew(
    '2026-01-15T12:00:00Z',
    { ...old, bean: colombia },
    {
      grind_weight: 18,
      brew_quantity: 280,
      brew_time: 180,
    },
  );
  // The weight of the beans put in counts instead of the ground weight.
  brew(
    '2026-02-05T12:00:00Z',
    { mill: electric, prep: v60, bean: kenya },
    {
      grind_weight: 18,
      bean_weight_in: 18.5,
      brew_quantity: 300,
      brew_time: 200,
    },
  );
  brew(
    '2026-02-20T12:00:00Z',
    { ...old, bean: colombia },
    {
      grind_weight: 20,
      brew_quantity: 320,
      brew_time: 210,
      attachments: [PHOTO],
    },
  );
  const recent = { mill: electric, prep: aeropress, bean: brazil };
  brew('2026-03-03T12:00:00Z', recent, {
    grind_weight: 15,
    brew_quantity: 200,
    brew_beverage_quantity: 180,
    brew_time: 90,
    rating: 3,
  });
  // Two brews on one day.
  brew('2026-03-10T10:00:00Z', recent, {
    grind_weight: 16,
    brew_quantity: 220,
    brew_time: 100,
    rating: 5,
  });
  brew(
    '2026-03-10T14:00:00Z',
    { ...old, bean: brazil },
    {
      grind_weight: 18,
      brew_quantity: 300,
      brew_time: 240,
    },
  );

  return {
    ...generated,
    BEANS: [sumatra, kenya, colombia, brazil],
    BREWS: brews,
    PREPARATION: [v60, aeropress],
    MILL: [hand, electric],
    WATER: [],
    SETTINGS: [{ ...generated.SETTINGS[0] }],
  };
}

/** Starts the app with the statistics data and opens the statistics page. */
export async function startWithStatistics(
  page: Page,
  data: SyntheticDataSet = createStatisticDataSet(),
): Promise<void> {
  await page.clock.install({ time: STATISTIC_TEST_NOW });
  await seedDatabase(page, data);
  await page.goto('/');
  await openStatistics(page);
}

/** The screens of the statistics: the overview, a page, its customizing and the sheets. */
export type StatisticScreen =
  'overview' | 'page' | 'customize' | 'card sheet' | 'period sheet';

const SCREENS: Readonly<Record<StatisticScreen, string>> = {
  overview: 'statistic',
  // Ionic keeps a page below the one in view; a page left with Back is gone.
  page: 'statistic-section:not(.ion-page-hidden)',
  customize: 'statistic-customize',
  'card sheet': 'app-statistic-card-sheet',
  'period sheet': 'app-statistic-range-sheet',
};

/** A screen of the statistics; the profile hub and Home have rows of the same names. */
export function statisticScreen(page: Page, screen: StatisticScreen): Locator {
  return page.locator(SCREENS[screen]);
}

/** Opens the overview "Statistics" from the profile. */
export async function openStatistics(page: Page): Promise<void> {
  await openFromProfile(page, 'Statistics');
  await expect(
    statisticScreen(page, 'overview').getByRole('heading', {
      name: 'Statistics',
      level: 1,
    }),
  ).toBeVisible();
}

/** The pages of the statistics, by their names in the overview. */
export type StatisticPageName =
  'General' | 'Brews' | 'Beans' | 'Preparations' | 'Grinders';

const PAGE_NAMES: StatisticPageName[] = [
  'General',
  'Brews',
  'Beans',
  'Preparations',
  'Grinders',
];

/** The row of a page in the overview, named "Beans 41 beans". */
export function pageRow(page: Page, name: StatisticPageName): Locator {
  return statisticScreen(page, 'overview').getByRole('button', {
    name: new RegExp(`^${name} \\d`),
  });
}

/** The rows of the five pages in the overview, as "name number". */
export async function expectPageRows(
  page: Page,
  expected: readonly string[],
): Promise<void> {
  for (const [index, name] of PAGE_NAMES.entries()) {
    await expect(pageRow(page, name)).toHaveAccessibleName(expected[index]);
  }
}

/** Opens a page from the overview. */
export async function openStatisticPage(
  page: Page,
  name: StatisticPageName,
): Promise<void> {
  await pageRow(page, name).click();
  await expect(
    statisticScreen(page, 'page').getByRole('heading', { name, level: 1 }),
  ).toBeVisible();
}

/** Back from a page to the overview. */
export async function backToOverview(page: Page): Promise<void> {
  await statisticScreen(page, 'page')
    .getByRole('button', { name: 'Back to Statistics' })
    .click();
  await expect(
    statisticScreen(page, 'overview').getByRole('heading', {
      name: 'Statistics',
      level: 1,
    }),
  ).toBeVisible();
}

/** The row "Period" of a screen, named with the period. */
export function rangeRow(within: Locator): Locator {
  return within.getByRole('button', { name: /^Period\b/ });
}

/** The app words of the periods in the sheet "Period". */
export type StatisticRange =
  'All time' | 'This month' | 'Last month' | 'This year' | 'Custom';

/** The periods in the sheet "Period". */
export function rangeChoice(page: Page): Locator {
  return statisticScreen(page, 'period sheet').getByRole('radiogroup', {
    name: 'Period',
  });
}

/** Opens the sheet "Period" from the row of a screen. */
export async function openRangeSheet(within: Locator): Promise<Locator> {
  await rangeRow(within).click();
  const page = within.page();
  await expect(rangeChoice(page)).toBeVisible();
  return statisticScreen(page, 'period sheet');
}

/** Takes a period in the sheet, from the row of a screen. */
export async function chooseRange(
  within: Locator,
  range: StatisticRange,
): Promise<void> {
  await openRangeSheet(within);
  const choice = rangeChoice(within.page());
  await choice.getByRole('radio', { name: new RegExp(`^${range}\\b`) }).click();
  if (range !== 'Custom') {
    await expect(choice).toHaveCount(0);
  }
}

/** What a screen reader hears of each element: its text without what is hidden from it. */
function heard(elements: Element[]): string[] {
  return elements.map((element) => {
    const copy = element.cloneNode(true) as Element;
    copy.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => {
      hidden.remove();
    });
    return (copy.textContent ?? '').replace(/\s+/g, ' ').trim();
  });
}

/** The numbers of the page General as a screen reader hears them, in the order of the page. */
export async function generalNumbers(page: Page): Promise<string[]> {
  return statisticScreen(page, 'page')
    .getByRole('region', { name: 'Key figures' })
    .getByRole('listitem')
    .evaluateAll(heard);
}

/** The sentences of the cards of a screen, each the text alternative of its chart. */
export async function cardSentences(within: Locator): Promise<string[]> {
  return within
    .getByRole('region')
    .evaluateAll((cards) =>
      cards
        .filter((card) => card.querySelector('[role="heading"]'))
        .map((card) =>
          (card.querySelector('p')?.textContent ?? '')
            .replace(/\s+/g, ' ')
            .trim(),
        ),
    );
}

/** The card of a screen named by its title. */
export function statisticCard(within: Locator, title: string): Locator {
  return within.getByRole('region', { name: title, exact: true });
}
