import type { Locator, Page, TestInfo } from '@playwright/test';

import { expect, test } from '../fixtures';
import {
  checkForm,
  FORM_APP,
  FORM_FRAME,
  formOpened,
  schemeApplied,
  tapInFrame,
} from './form';
import {
  editBeanDe,
  FRAME,
  greenBeanActionDe,
  openBeansDe,
  openGreenBeansDe,
  startWithFrameData,
} from './frame-data';
import type { Targets } from './measure';

/**
 * The bean page (add and edit, with stored beans of older versions, a blend, the opened parts)
 * and the green bean page against their frames in the concept, in German as the frames are.
 */

test.use({ appLanguage: 'de' });

/**
 * The most differences in height, padding, type, colour and presence each state showed in the
 * last measured run over all projects (the decided deviations among them, e.g. "Speichern"
 * as a pill below); more fails the check, so a regression shows.
 */
const BUDGET: Readonly<Record<string, number>> = {
  'bean/blend': 50,
  'bean/blend-alt': 45,
  'bean/blend-so': 50,
  'bean/grad': 43,
  'bean/ki': 47,
  'bean/neu': 41,
  'bean/offen': 44,
  'bean/rg': 41,
  'bean/selbst': 48,
  'bean/unk': 44,
  'green-bean/edit': 29,
  'green-bean/neu': 26,
  'green-bean/nogw': 29,
};

const APP: Targets = {
  ...FORM_APP,
  quick: 'ion-content > .quick button',
  recognised: '.recognised',
  groupTitle: 'h2.bq-form-group-title',
  dateRow: 'app-bean-date-row',
  dateQuick: 'app-bean-date-row .quick button',
  dateValue: 'app-bean-date-row button.date',
  selfRoasted: '#bean-form-from',
  selfRoastedName: '#bean-form-from .bq-pick-value',
  roastEdit: '#bean-form-roast-edit',
  roastType: '#bean-form-roast',
  roastTypeValue: '#bean-form-roast .bq-pick-shown',
  decaf: '#bean-form-decaffeinated',
  rating: '#bean-form-rating',
  stars: 'app-star-rating .stars',
  star: 'app-star-rating [role="radio"]',
  swatchChecked: 'app-roast-swatches [role="radio"][aria-checked="true"]',
  mix: 'app-bean-origins app-field-row',
  blendOffer: 'app-bean-origins .offer',
  blendOfferButton: 'app-bean-origins .offer button',
  originHead: 'app-bean-origins .origin-head',
  originShare: 'app-bean-origins .origin-head .share',
  originActions: 'app-bean-origins .actions',
  originMore: 'app-bean-origins app-more-row button',
  shares: 'app-bean-origins .shares',
  addOrigin: 'app-bean-origins .add',
  stock: '.stock',
  stockValue: '.stock-value',
  moreFields: 'app-more-row[label="BEAN_PAGE_MORE_FIELDS"] button',
  moreGroup: 'h3.more-group',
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
  selfRoastedName: 'button.pick:has(.s) .n',
  roastEdit: 'button.more[aria-label^="Röstung bearbeiten"]',
  roastType: 'button.row[data-v="rtype"]',
  roastTypeValue: 'button.row[data-v="rtype"] .v',
  decaf: '.row:has(.tog)',
  rating: '.row.rat',
  stars: '.stars',
  star: '.stars [role="radio"]',
  swatchChecked: '.sw [role="radio"][aria-checked="true"]',
  mix: '.segrow:has(.seg[aria-label^="Mischung"])',
  blendOffer: '.row:has(.tbtn[data-a="mix"])',
  blendOfferButton: '.tbtn[data-a="mix"]',
  originHead: 'button.ori',
  originShare: 'button.ori .pc',
  originActions: '.orib',
  originMore: 'button.more[data-a="omore"]',
  shares: '.sum',
  addOrigin: '.addrow[data-a="addori"]',
  stock: '.row.stock',
  stockValue: '.row.stock .v',
  moreFields: 'button.more[data-a="grp"]',
  moreGroup: '.grph',
};

const beanPage = (page: Page) => page.locator('app-bean-form').last();

async function check(
  page: Page,
  testInfo: TestInfo,
  name: string,
  screen: string,
  state: string,
  extra: {
    onFrame?: (frame: Locator) => Promise<void>;
    overlay?: boolean;
  } = {},
): Promise<void> {
  await checkForm(page, testInfo, {
    name,
    screen,
    state,
    app: beanPage(page),
    budget: BUDGET[name],
    appTargets: APP,
    frameTargets: IN_FRAME,
    ...extra,
  });
}

/** Back to the top of the page, without the focus of the last field. */
async function toTop(page: Page): Promise<void> {
  await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
  await beanPage(page)
    .locator('ion-content')
    .evaluate((content) =>
      (content as HTMLElement & { scrollToTop(): Promise<void> }).scrollToTop(),
    );
}

test('new bean: empty, typed in, a degree chosen, its rarer fields opened', async ({
  page,
}, testInfo) => {
  await startWithFrameData(page, 'de');
  await openBeansDe(page);
  await page
    .getByRole('button', { name: 'Bohne hinzufügen' })
    .filter({ visible: true })
    .click();
  await formOpened(page, /^Bohne hinzufügen$/);
  await schemeApplied(page, testInfo);
  await expect(beanPage(page)).toBeVisible();
  await check(page, testInfo, 'bean/neu', 'bean', 'neu');

  // The values the frame draws after the import, typed in: the browser has no import from
  // photos (it needs the camera and the AI of the device).
  const combo = (name: string) =>
    page.getByRole('combobox', { name, exact: true, disabled: false });
  await page
    .getByRole('textbox', { name: /^Name/, disabled: false })
    .fill('Kiambu AA');
  await combo('Röster').fill('Röstwerk Nord');
  await page.keyboard.press('Escape');
  await page
    .getByRole('textbox', { name: /^Gewicht/, disabled: false })
    .fill('250');
  await page.getByRole('radio', { name: 'Filter', exact: true }).click();
  await page.getByRole('radio', { name: 'Single Origin' }).click();
  for (const [name, value] of [
    ['Herkunftsland', 'Kenia'],
    ['Region', 'Kiambu'],
    ['Varietät', 'SL28, SL34'],
    ['Aufbereitung', 'gewaschen'],
  ] as const) {
    await combo(name).fill(value);
    await page.keyboard.press('Escape');
  }
  await toTop(page);
  await check(page, testInfo, 'bean/ki', 'bean', 'ki');

  // A degree chosen: the field with its ring and tick.
  const third = page.getByRole('radio', { name: /^3 von 5/ }).first();
  await third.click();
  await expect(third).toBeChecked();
  await toTop(page);
  await check(page, testInfo, 'bean/grad', 'bean', 'neu', {
    onFrame: (frame) => tapInFrame(frame, '[data-a="rg"][data-v="3"]'),
  });

  // "Weitere Angaben · 4" and "Weitere Felder" opened, with their groups.
  await page.getByRole('button', { name: /^Weitere Angaben/ }).click();
  const more = page.getByRole('button', { name: /^Weitere Felder/ });
  await more.click();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  await toTop(page);
  await check(page, testInfo, 'bean/offen', 'bean', 'neu', {
    onFrame: async (frame) => {
      await tapInFrame(frame, 'button.more[data-a="omore"]');
      await tapInFrame(frame, 'button.more[data-a="grp"]');
    },
  });
});

for (const [state, name] of [
  ['rg', FRAME.degree],
  ['unk', FRAME.twoOrigins],
  ['blend-alt', FRAME.oldBlend],
  ['selbst', FRAME.kenia],
] as const) {
  test(`stored bean "${state}" against the concept frame`, async ({
    page,
  }, testInfo) => {
    await startWithFrameData(page, 'de');
    await openBeansDe(page);
    await editBeanDe(page, name);
    await formOpened(page, /^Bohne bearbeiten$/);
    await schemeApplied(page, testInfo);
    await expect(beanPage(page)).toBeVisible();
    await check(page, testInfo, `bean/${state}`, 'bean', state);
  });
}

test('blend: an origin opened, then Single Origin with its question', async ({
  page,
}, testInfo) => {
  await startWithFrameData(page, 'de');
  await openBeansDe(page);
  await editBeanDe(page, FRAME.blend);
  await formOpened(page, /^Bohne bearbeiten$/);
  await schemeApplied(page, testInfo);
  // The frame draws the second origin open.
  await beanPage(page).locator('app-bean-origins .origin-head').nth(1).click();
  await expect(
    page.getByRole('button', { name: /^Herkunft entfernen/ }).first(),
  ).toBeVisible();
  await check(page, testInfo, 'bean/blend', 'bean-blend', 'blend');

  // Single Origin asks before an origin goes.
  await page.getByRole('radio', { name: 'Single Origin' }).click();
  // An alert: a dialog in Chromium, an alertdialog in WebKit.
  await expect(page.locator('ion-alert').last()).toBeVisible();
  await check(page, testInfo, 'bean/blend-so', 'bean-blend', 'blend-so', {
    overlay: true,
  });
});

test('new green bean against the concept frame', async ({ page }, testInfo) => {
  await startWithFrameData(page, 'de');
  await openGreenBeansDe(page);
  await page.getByRole('button', { name: 'Rohkaffee hinzufügen' }).click();
  await formOpened(page, /^Rohkaffee hinzufügen$/);
  await schemeApplied(page, testInfo);
  await expect(beanPage(page)).toBeVisible();
  await check(page, testInfo, 'green-bean/neu', 'green-bean', 'neu');
});

for (const [state, name] of [
  ['edit', FRAME.kenia],
  ['nogw', FRAME.brasil],
] as const) {
  test(`green bean "${state}" against the concept frame`, async ({
    page,
  }, testInfo) => {
    await startWithFrameData(page, 'de');
    await openGreenBeansDe(page);
    await greenBeanActionDe(page, name, 'Bearbeiten');
    await formOpened(page, /^Rohkaffee bearbeiten$/);
    await schemeApplied(page, testInfo);
    await expect(beanPage(page)).toBeVisible();
    await check(page, testInfo, `green-bean/${state}`, 'green-bean', state);
  });
}
