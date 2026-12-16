import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { BEANS } from '../support/bean-data';
import {
  BEAN_TEST_NOW,
  beanAction,
  findBean,
  openBeansTab,
  showBeanSegment,
} from '../support/beans';
import {
  createRoastingDataSet,
  GREEN_BEANS,
  greenBeanAction,
  startWithGreenBeans,
} from '../support/roasting';
import { seedDatabase } from '../support/seed';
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
 * The roast mask against its frames in the concept: recording a roast from a green bean,
 * editing the roast of a roasted bean and of one frozen portion of it.
 */

const SETUP = 'ion-content > section:nth-of-type(1)';
const MEASURE = 'ion-content > section:nth-of-type(2)';
const RESULT = 'ion-content > section:nth-of-type(3)';

const APP: Targets = {
  ...FORM_APP,
  head: '.head-line',
  groupTitle: 'h2.bq-form-group-title',
  machine: '#roast-form-machine',
  greenWeight: `${SETUP} app-cell.beside`,
  greenNote: `${SETUP} .note, ${SETUP} app-cell .note`,
  dateRow: 'app-field-row:has(#roast-form-date)',
  dateValue: '#roast-form-date',
  timeCell: `${MEASURE} app-cell:has(input[inputmode="numeric"])`,
  tempCell: `${MEASURE} app-cell:has(input[inputmode="decimal"])`,
  development: `${MEASURE} app-cell.readonly`,
  lastRoast: '.add-row',
  roastMore: `${MEASURE} app-more-row button`,
  weightOut: `${RESULT} app-cell:not(.readonly)`,
  loss: `${RESULT} app-cell.readonly`,
  roastType: '#roast-form-type',
  notes: `${RESULT} app-cell.wide:last-child`,
  copy: '#roast-form-copy',
};

const IN_FRAME: Targets = {
  ...FORM_FRAME,
  head: 'p.pre',
  groupTitle: 'h2.ghead',
  machine: 'button.pick:has(.s)',
  greenWeight: 'label.row:has([data-r="green"])',
  greenNote: '.note2:not([hidden])',
  dateRow: '.segrow:has(.qd), .segrow:has(.val2)',
  dateValue: '.segrow .val2',
  timeCell: '.cell:has([data-rt])',
  tempCell: '.cell:has([data-r="end"])',
  // The frame has no development cell.
  development: '.cell.development',
  lastRoast: '.addrow[data-a="lastroast"]',
  roastMore: 'button.more[data-a="rmore"]',
  weightOut: '.cell:has([data-r="out"])',
  loss: 'section[aria-label="Ergebnis"] .cell.ro',
  roastType: 'button.row[data-v="rtype"]',
  notes: '.notes',
  copy: 'button.pick[data-v="roastbean"]',
};

const data = () => withMeasuredRoast(createRoastingDataSet());

async function editRoast(
  page: Page,
  name: string,
  segment?: 'Frozen',
): Promise<void> {
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, data());
  await page.goto('/');
  await openBeansTab(page);
  if (segment) {
    await showBeanSegment(page, segment);
  }
  await findBean(page, name);
  // The card of a frozen bag stands for its first portion.
  await beanAction(page, name, 'Edit');
  await page.getByRole('button', { name: /^Edit roast/ }).click();
  await formOpened(page, /^(Roast|Edit roast)$/);
}

const mask = (page: Page) => page.locator('app-roast-form').last();

test('recording a roast against the concept frame', async ({
  page,
}, testInfo) => {
  await startWithGreenBeans(page, data());
  await greenBeanAction(page, GREEN_BEANS.brazil, 'Roast');
  await formOpened(page, /^(Roast|Edit roast)$/);
  await schemeApplied(page, testInfo);
  await expect(mask(page)).toBeVisible();
  await checkForm(page, testInfo, {
    name: 'roast/neu',
    screen: 'roast-record',
    app: mask(page),
    appTargets: APP,
    frameTargets: IN_FRAME,
  });
});

test('editing a roast against the concept frame', async ({
  page,
}, testInfo) => {
  await editRoast(page, BEANS.alpha);
  await schemeApplied(page, testInfo);
  await expect(mask(page)).toBeVisible();
  await checkForm(page, testInfo, {
    name: 'roast/edit',
    screen: 'roast-edit',
    app: mask(page),
    appTargets: APP,
    frameTargets: IN_FRAME,
  });
});

test('editing the roast of a frozen portion against the concept frame', async ({
  page,
}, testInfo) => {
  await editRoast(page, BEANS.portion, 'Frozen');
  await schemeApplied(page, testInfo);
  await expect(mask(page)).toBeVisible();
  await checkForm(page, testInfo, {
    name: 'roast/frozen',
    screen: 'roast-frozen',
    app: mask(page),
    appTargets: APP,
    frameTargets: IN_FRAME,
  });
});
