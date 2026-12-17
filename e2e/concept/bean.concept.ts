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
  // Four measures with pictures in one run; WebKit on a tablet needs longer.
  test.setTimeout(90_000);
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

test('blend: a new one with an origin opened, then Single Origin with its question', async ({
  page,
}, testInfo) => {
  // The frame draws a new bean: the blend is typed into an added one as well.
  await startWithFrameData(page, 'de');
  await openBeansDe(page);
  await page
    .getByRole('button', { name: 'Bohne hinzufügen' })
    .filter({ visible: true })
    .click();
  await formOpened(page, /^Bohne hinzufügen$/);
  await schemeApplied(page, testInfo);
  const form = beanPage(page);
  const box = (name: RegExp) =>
    form.getByRole('textbox', { name, disabled: false }).last();
  const combo = (name: RegExp) =>
    form.getByRole('combobox', { name, disabled: false }).last();
  const origin = async (values: string[]) => {
    await openLast();
    for (const [name, value] of [
      [/Herkunftsland$/, values[0]],
      [/Region$/, values[1]],
      [/Varietät$/, values[2]],
      [/Aufbereitung$/, values[3]],
    ] as const) {
      await combo(name).fill(value);
      await page.keyboard.press('Escape');
    }
  };
  // The last origin open, to type into it.
  const openLast = async () => {
    const head = form.locator('app-bean-origins .origin-head').last();
    if ((await head.getAttribute('aria-expanded')) !== 'true') {
      await head.click();
    }
    await expect(head).toHaveAttribute('aria-expanded', 'true');
  };
  await box(/^Name/).fill('Hausmischung Nord');
  await combo(/^Röster$/).fill('Hanseatic');
  await page.keyboard.press('Escape');
  await box(/^Gewicht/).fill('1000');
  await box(/^Kosten/).fill('24,90');
  await form.getByRole('radio', { name: 'Espresso', exact: true }).click();
  await form
    .getByRole('radio', { name: /^4 von 5/ })
    .first()
    .click();
  await form.getByRole('radio', { name: 'Blend', exact: true }).click();
  const add = form.getByRole('button', { name: 'Weitere Herkunft hinzufügen' });
  // A blend lists its first origin as a row of its own.
  await expect(form.locator('app-bean-origins .origin-head')).toHaveCount(1);
  await openLast();
  await box(/Prozentualer Anteil/).fill('60');
  await origin(['Brasilien', 'Cerrado Mineiro', 'Bourbon', 'natural']);
  await add.click();
  // Typed only once the new origin shows: else the first one takes it.
  await expect(form.locator('app-bean-origins .origin-head')).toHaveCount(2);
  await openLast();
  await box(/Prozentualer Anteil/).fill('30');
  await origin(['Indien', 'Chikmagalur', 'Robusta', 'gewaschen']);
  // The frame draws the first origin closed and the second open.
  const first = form.locator('app-bean-origins .origin-head').first();
  if ((await first.getAttribute('aria-expanded')) === 'true') {
    await first.click();
  }
  await expect(first).toHaveAttribute('aria-expanded', 'false');
  await toTop(page);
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
