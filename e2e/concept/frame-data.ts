import type { Page } from '@playwright/test';

import { expect } from '../fixtures';
import { BEANS } from '../support/bean-data';
import { BEAN_TEST_NOW } from '../support/beans';
import {
  createRoastingDataSet,
  type RoastingDataSet,
  type StoredGreenBean,
} from '../support/roasting';
import { seedDatabase } from '../support/seed';
import type { SyntheticBeanInformation } from '../support/synthetic-data';

/**
 * The beans, green beans and roasts the frames of the concept draw, in German as the frames are,
 * and the way to their pages in a German app.
 */

const DAY_MS = 86_400_000;
const daysAgo = (days: number) =>
  new Date(BEAN_TEST_NOW.getTime() - days * DAY_MS).toISOString();

/** Names of the beans and green beans of the frames. */
export const FRAME = {
  kenia: 'Kenia Kiambu',
  brasil: 'Brasil Cerrado',
  portion: 'Kiambu eingefroren',
  degree: 'Santa Petrona',
  twoOrigins: 'Ethiopia Mix',
  oldBlend: 'Espresso Classico',
  blend: 'Hausmischung Nord',
  machine: 'Kaffelogic Nano 7',
} as const;

const origin = (
  country: string,
  values: Partial<SyntheticBeanInformation> = {},
): SyntheticBeanInformation => ({
  country,
  region: '',
  farm: '',
  farmer: '',
  elevation: '',
  harvest_time: '',
  variety: '',
  processing: '',
  certification: '',
  percentage: 0,
  purchasing_price: 0,
  fob_price: 0,
  ...values,
});

const KENIA_ORIGIN = origin('Kenia', {
  region: 'Kiambu',
  variety: 'SL28, SL34',
  processing: 'gewaschen',
  harvest_time: '2025/26',
});

/** The measures of the roast of "Kenia Kiambu": 9:40 · 212 °C, first crack 7:55 · 196 °C. */
const MEASURES = {
  roast_length: 580,
  drop_temperature: 212,
  first_crack_minute: 475,
  first_crack_temperature: 196,
  second_crack_minute: 0,
  second_crack_temperature: 0,
  outside_temperature: 21,
  humidity: 48,
};

export function frameData(language: string): RoastingDataSet {
  const data = createRoastingDataSet();
  const settings = data.SETTINGS[0] as (typeof data.SETTINGS)[number] & {
    language: string;
  };
  settings.language = language;
  settings.theme_mode = 'DEVICE';

  const machine = {
    ...data.ROASTING_MACHINES[0],
    name: FRAME.machine,
    note: '',
    config: { ...data.ROASTING_MACHINES[0].config, uuid: 'roaster-frame-1' },
  };
  data.ROASTING_MACHINES.push(machine);

  const green = (
    index: number,
    name: string,
    values: Partial<StoredGreenBean>,
  ): StoredGreenBean => ({
    ...data.GREEN_BEANS[0],
    name,
    aromatics: '',
    note: '',
    config: { ...data.GREEN_BEANS[0].config, uuid: `green-frame-${index}` },
    ...values,
  });
  // Bought with 3 000 g; the roasts below used 600 g of it.
  const kenia = green(1, FRAME.kenia, {
    weight: 3000,
    cost: 54,
    date: daysAgo(60),
    rating: 4,
    aromatics: 'Johannisbeere, Tomate',
    bean_information: [KENIA_ORIGIN],
  });
  // Without a weight: the stock cannot be counted.
  const brasil = green(2, FRAME.brasil, {
    weight: 0,
    date: daysAgo(90),
    bean_information: [
      origin('Brasilien', { region: 'Cerrado Mineiro', processing: 'natural' }),
    ],
  });
  data.GREEN_BEANS.push(kenia, brasil);

  const plain = data.BEANS.find((bean) => bean.name === BEANS.small)!;
  const bean = (
    index: number,
    name: string,
    values: Partial<RoastingDataSet['BEANS'][number]>,
  ): RoastingDataSet['BEANS'][number] => ({
    ...plain,
    name,
    roaster: 'Röstwerk Nord',
    weight: 250,
    roastingDate: daysAgo(10),
    frozenGroupId: '',
    frozenId: '',
    frozenDate: '',
    config: { ...plain.config, uuid: `bean-frame-${index}` },
    ...values,
  });
  const roastOf = (greenWeight: number) => ({
    ...plain.bean_roast_information,
    ...MEASURES,
    roaster_machine: machine.config.uuid,
    bean_uuid: kenia.config.uuid,
    green_bean_weight: greenWeight,
  });

  data.BEANS.push(
    // Roasted here: 120 g of "Kenia Kiambu" to 101 g, degree 2, rated 4.
    bean(1, FRAME.kenia, {
      roaster: '',
      weight: 101,
      roastingDate: daysAgo(5),
      roast_range: 2,
      bean_roasting_type: 'FILTER',
      aromatics: 'Johannisbeere, Tomate',
      rating: 4,
      bean_information: [KENIA_ORIGIN],
      bean_roast_information: roastOf(120),
    }),
    // A roast of 120 g frozen in three portions of 40 g.
    ...[1, 2, 3].map((part) =>
      bean(1 + part, FRAME.portion, {
        roaster: '',
        weight: 33.7,
        roastingDate: daysAgo(5),
        frozenDate: daysAgo(4),
        frozenId: `KK${part}`,
        frozenGroupId: 'group-kiambu',
        bean_information: [KENIA_ORIGIN],
        bean_roast_information: roastOf(40),
      }),
    ),
    // Four more roasts of 120 g each.
    ...[1, 2, 3, 4].map((roast) =>
      bean(10 + roast, `Kiambu Röstung ${roast}`, {
        roaster: '',
        weight: 0,
        finished: true,
        roastingDate: daysAgo(20 + roast),
        bean_roast_information: roastOf(roast === 4 ? 0 : 120),
      }),
    ),
    // A roast degree of a half stage, a custom roast name with another type.
    bean(20, FRAME.degree, {
      roastingDate: daysAgo(3),
      roast_range: 2.5,
      roast: 'CITY_ROAST',
      roast_custom: 'Nordic light',
      bean_roasting_type: 'FILTER',
      bean_information: [
        origin('Guatemala', { variety: 'Bourbon', processing: 'gewaschen' }),
      ],
    }),
    // Two origins and no mix, as a scanned bag came in.
    bean(21, FRAME.twoOrigins, {
      roaster: 'Bonanza',
      // Older versions stored a mix the type of today no longer names.
      beanMix: 'UNKNOWN' as 'SINGLE_ORIGIN',
      bean_roasting_type: 'OMNI',
      bean_information: [
        origin('Ethiopia', {
          region: 'Guji',
          variety: 'Heirloom',
          processing: 'natural',
        }),
        origin('Ethiopia', {
          region: 'Sidama',
          variety: 'Heirloom',
          processing: 'washed',
        }),
      ],
    }),
    // A blend where only the first origin has a share.
    bean(22, FRAME.oldBlend, {
      beanMix: 'BLEND',
      bean_roasting_type: 'ESPRESSO',
      weight: 500,
      bean_information: [
        origin('Brasilien', { percentage: 100, processing: 'natural' }),
        origin('Kolumbien'),
        origin('Indien', { variety: 'Robusta' }),
      ],
    }),
    // The blend of the frame "Blend, 90 %".
    bean(23, FRAME.blend, {
      roaster: 'Hanseatic',
      weight: 1000,
      cost: 24.9,
      roast_range: 4,
      beanMix: 'BLEND',
      bean_roasting_type: 'ESPRESSO',
      bean_information: [
        origin('Brasilien', {
          percentage: 60,
          region: 'Cerrado Mineiro',
          variety: 'Bourbon',
          processing: 'natural',
        }),
        origin('Indien', {
          percentage: 30,
          region: 'Chikmagalur',
          variety: 'Robusta',
          processing: 'gewaschen',
        }),
      ],
    }),
  );
  return data;
}

/** Starts the app in `language` with the data of the frames, at the clock of the bean tests. */
export async function startWithFrameData(
  page: Page,
  language: string,
): Promise<void> {
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, frameData(language));
  await page.goto('/');
}

const mainTab = (page: Page, name: RegExp) => {
  const nav = page.getByRole('navigation').first();
  return nav
    .getByRole('tab', { name })
    .or(nav.getByRole('link', { name }))
    .first();
};

/** "Bohnen" in the main navigation. */
export async function openBeansDe(page: Page): Promise<void> {
  await mainTab(page, /^Bohnen/).click();
  await expect(
    page
      .getByRole('button', { name: 'Bohne hinzufügen' })
      .filter({ visible: true }),
  ).toHaveCount(1);
}

/** Opens a bean for editing through its card; a frozen one after "Gefroren" in the filter. */
export async function editBeanDe(
  page: Page,
  name: string,
  frozen = false,
): Promise<void> {
  if (frozen) {
    await page
      .getByRole('button', { name: /^Sortieren und filtern/ })
      .filter({ visible: true })
      .click();
    await page.getByRole('checkbox', { name: /^Gefroren,/ }).click();
    await page.getByRole('button', { name: / anzeigen$/ }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Sortieren und filtern' }),
    ).toHaveCount(0);
  }
  const search = page.getByRole('searchbox').filter({ visible: true });
  await search.fill(name);
  await search.blur();
  const named = new RegExp(`^${name} ?(,|$)`);
  const card = page
    .locator('app-bean-card')
    .filter({ visible: true })
    .filter({ has: page.getByRole('button', { name: named }) })
    .first();
  const head = card.getByRole('button', { name: named }).first();
  await expect(head).toBeVisible();
  if ((await head.getAttribute('aria-expanded')) !== 'true') {
    await head.click();
  }
  const portion = card.getByRole('list').getByRole('button').first();
  const more = card.getByRole('button', { name: /^Weitere Aktionen für / });
  await expect(portion.or(more).first()).toBeVisible();
  await ((await portion.count()) > 0 ? portion : more).click();
  await page.getByRole('menuitem', { name: 'Bearbeiten', exact: true }).click();
}

/** A list of the profile through its row `row`, shown once its add button `add` is. */
async function openProfileListDe(
  page: Page,
  row: RegExp,
  add: string,
): Promise<void> {
  const profile = mainTab(page, /^Profil/);
  await expect(async () => {
    await profile.click();
    await expect(page).toHaveURL(/\/home\/profile$/, { timeout: 2000 });
  }).toPass();
  await page.getByRole('button', { name: row }).first().click();
  await expect(page.getByRole('button', { name: add }).first()).toBeVisible();
}

/** The green bean page, reached through the profile. */
export function openGreenBeansDe(page: Page): Promise<void> {
  return openProfileListDe(page, /^Rohkaffee/, 'Rohkaffee hinzufügen');
}

/** The roasting machines, reached through the profile. */
export function openRoastingMachinesDe(page: Page): Promise<void> {
  return openProfileListDe(page, /^Röstmaschinen/, 'Röstmaschine hinzufügen');
}

/** An entry of the menu of a green bean card, e.g. "Bearbeiten" or "Rösten". */
export async function greenBeanActionDe(
  page: Page,
  name: string,
  action: string,
): Promise<void> {
  // The list renders the cards near the screen only: the search brings it up.
  const search = page.getByRole('searchbox', { name: 'Rohkaffee durchsuchen' });
  await search.fill(name);
  await search.blur();
  const head = page
    .getByRole('button', { name: new RegExp(`^${name} ?(,|$)`) })
    .filter({ visible: true })
    .first();
  if ((await head.getAttribute('aria-expanded')) !== 'true') {
    await head.click();
  }
  await page
    .getByRole('button', { name: `Weitere Aktionen für ${name}` })
    .filter({ visible: true })
    .first()
    .click();
  await page.getByRole('menuitem', { name: action, exact: true }).click();
}
