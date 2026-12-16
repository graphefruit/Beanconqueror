import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { BEANS } from '../support/bean-data';
import {
  BEAN_TEST_NOW,
  beanAction,
  beanField,
  findBean,
  openBeansTab,
  suggestionField,
} from '../support/beans';
import {
  createRoastingDataSet,
  GREEN_BEANS,
  greenBeanAction,
  startWithGreenBeans,
  type RoastingDataSet,
} from '../support/roasting';
import { seedDatabase } from '../support/seed';
import type { SyntheticBeanInformation } from '../support/synthetic-data';
import {
  checkForm,
  FORM_APP,
  FORM_FRAME,
  formOpened,
  schemeApplied,
  withMeasuredRoast,
} from './form';
import type { Targets } from './measure';

/**
 * The bean page (add and edit, with stored beans of older versions) and the green bean page
 * against their frames in the concept, each state beside the frame state that draws it.
 */

const APP: Targets = {
  ...FORM_APP,
  quick: 'ion-content > .quick button',
  recognised: '.recognised',
  groupTitle: 'h2.bq-form-group-title',
  dateRow: 'app-bean-date-row',
  dateQuick: 'app-bean-date-row .quick button',
  dateValue: 'app-bean-date-row button.date',
  selfRoasted: 'app-choice-row:has(#bean-form-from)',
  roastType: 'app-choice-row:has(#bean-form-roast)',
  decaf: '#bean-form-decaffeinated',
  rating: '#bean-form-rating',
  stars: 'app-star-rating .stars',
  star: 'app-star-rating [role="radio"]',
  mix: 'app-bean-origins app-field-row',
  blendOffer: 'app-bean-origins .offer',
  originHead: 'app-bean-origins .origin-head',
  originMore: 'app-bean-origins app-more-row button',
  shares: 'app-bean-origins .shares',
  addOrigin: 'app-bean-origins .add',
  stock: '.stock',
  moreFields: 'app-more-row[label="BEAN_PAGE_MORE_FIELDS"] button',
};

const IN_FRAME: Targets = {
  ...FORM_FRAME,
  quick: '.quick button',
  recognised: '.recog',
  groupTitle: 'h2.ghead',
  dateRow: '.segrow:has(.qd), .segrow:has(.val2)',
  dateQuick: '.qd .tbtn',
  dateValue: '.segrow .val2',
  selfRoasted: 'button.pick:has(.s)',
  roastType: 'button.row[data-v="rtype"]',
  decaf: '.row:has(.tog)',
  rating: '.row.rat',
  stars: '.stars',
  star: '.stars [role="radio"]',
  mix: '.segrow:has(.seg[aria-label^="Mischung"])',
  blendOffer: '.row:has(.tbtn[data-a="mix"])',
  originHead: 'button.ori',
  originMore: 'button.more[data-a="omore"]',
  shares: '.sum',
  addOrigin: '.addrow[data-a="addori"]',
  stock: '.row.stock',
  moreFields: 'button.more[data-a="grp"]',
};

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

/** Beans as older versions stored them, as the frame states "Bestand" draw them. */
const STORED = {
  degree: 'Santa Petrona',
  twoOrigins: 'Ethiopia Mix',
  oldBlend: 'Espresso Classico',
} as const;

function storedData(): RoastingDataSet {
  const data = withMeasuredRoast(createRoastingDataSet());
  const plain = data.BEANS.find((bean) => bean.name === BEANS.small)!;
  const stored = (
    index: number,
    name: string,
    values: Partial<RoastingDataSet['BEANS'][number]>,
  ) => ({
    ...plain,
    name,
    roaster: 'Röstwerk Nord',
    weight: 250,
    config: { ...plain.config, uuid: `bean-0000-4000-8000-9${index}` },
    ...values,
  });
  data.BEANS.push(
    // A roast degree of a half stage and a custom roast name with another roast type.
    stored(1, STORED.degree, {
      roast_range: 2.5,
      roast: 'CITY_ROAST',
      roast_custom: 'Nordic light',
      bean_information: [
        origin('Guatemala', { variety: 'Bourbon', processing: 'washed' }),
      ],
    }),
    // Two origins and no mix, as a scanned bag came in.
    stored(2, STORED.twoOrigins, {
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
    stored(3, STORED.oldBlend, {
      beanMix: 'BLEND',
      bean_roasting_type: 'ESPRESSO',
      weight: 500,
      bean_information: [
        origin('Brazil', { percentage: 100, processing: 'natural' }),
        origin('Colombia'),
        origin('India', { variety: 'Robusta' }),
      ],
    }),
  );
  // Without a weight the green bean page shows no stock.
  data.GREEN_BEANS.find((bean) => bean.name === GREEN_BEANS.ethiopia)!.weight =
    0;
  return data;
}

async function startWithStored(page: Page): Promise<void> {
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, storedData());
  await page.goto('/');
  await openBeansTab(page);
}

async function editBean(page: Page, name: string): Promise<void> {
  await findBean(page, name);
  await beanAction(page, name, 'Edit');
  await formOpened(page, /^Edit bean$/);
}

const beanPage = (page: Page) => page.locator('app-bean-form').last();

test('new bean, empty and typed in, against the concept frame', async ({
  page,
}, testInfo) => {
  await startWithStored(page);
  await page
    .getByRole('button', { name: 'Add bean' })
    .filter({ visible: true })
    .click();
  await formOpened(page, /^Add bean$/);
  await schemeApplied(page, testInfo);
  await expect(beanPage(page)).toBeVisible();
  const check = {
    screen: 'bean',
    app: beanPage(page),
    appTargets: APP,
    frameTargets: IN_FRAME,
  };
  await checkForm(page, testInfo, { ...check, name: 'bean/neu', state: 'neu' });

  // The values the frame draws after the import, typed in by hand.
  await beanField(page, /^Name/).fill('Kiambu AA');
  await suggestionField(page, 'Roaster').fill('Röstwerk Nord');
  await page.keyboard.press('Escape');
  await beanField(page, /^Weight/).fill('250');
  await page.getByRole('radio', { name: 'Filter', exact: true }).click();
  await page.getByRole('radio', { name: 'Single Origin' }).click();
  await suggestionField(page, 'Country').fill('Kenya');
  await page.keyboard.press('Escape');
  await expect(beanField(page, /^Weight/)).toHaveValue('250');
  // Measured from the top, without the focus of the last field.
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await beanPage(page)
    .locator('ion-content')
    .evaluate((content) =>
      (content as HTMLElement & { scrollToTop(): Promise<void> }).scrollToTop(),
    );
  await checkForm(page, testInfo, { ...check, name: 'bean/ki', state: 'ki' });
});

for (const [state, name] of [
  ['rg', STORED.degree],
  ['unk', STORED.twoOrigins],
  ['blend-alt', STORED.oldBlend],
  ['selbst', BEANS.alpha],
] as const) {
  test(`stored bean "${state}" against the concept frame`, async ({
    page,
  }, testInfo) => {
    await startWithStored(page);
    await editBean(page, name);
    await schemeApplied(page, testInfo);
    await expect(beanPage(page)).toBeVisible();
    await checkForm(page, testInfo, {
      name: `bean/${state}`,
      screen: 'bean',
      state,
      app: beanPage(page),
      appTargets: APP,
      frameTargets: IN_FRAME,
    });
  });
}

test('new green bean against the concept frame', async ({ page }, testInfo) => {
  await startWithGreenBeans(page, storedData());
  await page.getByRole('button', { name: 'Add green bean' }).click();
  await formOpened(page, /^Add green coffee$/);
  await schemeApplied(page, testInfo);
  await expect(beanPage(page)).toBeVisible();
  await checkForm(page, testInfo, {
    name: 'green-bean/neu',
    screen: 'green-bean',
    state: 'neu',
    app: beanPage(page),
    appTargets: APP,
    frameTargets: IN_FRAME,
  });
});

for (const [state, name] of [
  ['edit', GREEN_BEANS.brazil],
  ['nogw', GREEN_BEANS.ethiopia],
] as const) {
  test(`green bean "${state}" against the concept frame`, async ({
    page,
  }, testInfo) => {
    await startWithGreenBeans(page, storedData());
    await greenBeanAction(page, name, 'Edit');
    await formOpened(page, /^Edit green coffee$/);
    await schemeApplied(page, testInfo);
    await expect(beanPage(page)).toBeVisible();
    await checkForm(page, testInfo, {
      name: `green-bean/${state}`,
      screen: 'green-bean',
      state,
      app: beanPage(page),
      appTargets: APP,
      frameTargets: IN_FRAME,
    });
  });
}
