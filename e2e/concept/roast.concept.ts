import type { Locator, Page, TestInfo } from '@playwright/test';

import { expect, test } from '../fixtures';
import {
  checkForm,
  FORM_APP,
  FORM_FRAME,
  formOpened,
  pictures,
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
 * The roast mask against its frames in the concept, in German: recording a roast from a green
 * bean with its hints, sheets and message, editing the roast of a roasted bean and of one frozen
 * portion of it.
 */

test.use({ appLanguage: 'de' });

const SETUP = 'ion-content > section:nth-of-type(1)';
const MEASURE = 'ion-content > section:nth-of-type(2)';
const RESULT = 'ion-content > section:nth-of-type(3)';

/**
 * The most differences in height, padding, type, colour and presence each state showed in the
 * last measured run over all projects (the decided deviations among them, e.g. "Speichern"
 * as a pill below); more fails the check, so a regression shows.
 */
const BUDGET: Readonly<Record<string, number>> = {
  'roast/edit': 34,
  'roast/edit-lager': 38,
  'roast/frozen': 34,
  'roast/hinweise': 50,
  'roast/neu': 43,
  'roast/reihenfolge': 50,
};

const APP: Targets = {
  ...FORM_APP,
  head: '.head-line',
  groupTitle: 'h2.bq-form-group-title',
  machine: '#roast-form-machine',
  machineValue: '#roast-form-machine .bq-pick-value',
  greenWeight: `${SETUP} app-cell.beside`,
  greenNote: `${SETUP} p.note, ${SETUP} app-cell .note`,
  dateRow: 'app-field-row:has(#roast-form-date)',
  dateValue: '#roast-form-date',
  timeCell: `${MEASURE} app-cell:has(input[inputmode="numeric"])`,
  timeNote: `${MEASURE} app-cell:has(input[inputmode="numeric"]) .note`,
  tempCell: `${MEASURE} app-cell:has(input[inputmode="decimal"])`,
  development: `${MEASURE} app-cell.readonly`,
  lastRoast: '.add-row',
  roastMore: `${MEASURE} app-more-row button`,
  weightOut: `${RESULT} app-cell:not(.readonly)`,
  weightOutNote: `${RESULT} app-cell:not(.readonly) .note`,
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
  machineValue: 'button.pick:has(.s) .n',
  greenWeight: 'label.row:has([data-r="green"])',
  greenNote: '.note2:not([hidden])',
  dateRow: '.segrow:has(.qd), .segrow:has(.val2)',
  dateValue: '.segrow .val2',
  timeCell: '.cell:has([data-rt])',
  timeNote: '.cell:has([data-rt]) .src',
  tempCell: '.cell:has([data-r="end"])',
  // The frame draws no development cell; it was decided after the frame.
  development: '.cell.development',
  lastRoast: '.addrow[data-a="lastroast"]',
  roastMore: 'button.more[data-a="rmore"]',
  weightOut: '.cell:has([data-r="out"])',
  weightOutNote: '#r-roast .note2.w:not([hidden])',
  loss: 'section[aria-label="Ergebnis"] .cell.ro',
  roastType: 'button.row[data-v="rtype"]',
  notes: '.notes',
  copy: 'button.pick[data-v="roastbean"]',
};

const mask = (page: Page) => page.locator('app-roast-form').last();

async function check(
  page: Page,
  testInfo: TestInfo,
  name: string,
  screen: string,
  extra: {
    onFrame?: (frame: Locator) => Promise<void>;
    overlay?: boolean;
  } = {},
): Promise<void> {
  await checkForm(page, testInfo, {
    name,
    screen,
    app: mask(page),
    budget: BUDGET[name],
    appTargets: APP,
    frameTargets: IN_FRAME,
    ...extra,
  });
}

const typed = (page: Page, name: RegExp) =>
  mask(page).getByRole('textbox', { name, disabled: false });

async function editRoast(page: Page, name: string, frozen = false) {
  await startWithFrameData(page, 'de');
  await openBeansDe(page);
  await editBeanDe(page, name, frozen);
  await formOpened(page, /^Bohne bearbeiten$/);
  await page.getByRole('button', { name: /^Röstung bearbeiten/ }).click();
  await formOpened(page, /^Röstung bearbeiten$/);
}

test('recording a roast: empty, its hints, its sheets and the message after saving', async ({
  page,
}, testInfo) => {
  await startWithFrameData(page, 'de');
  await openGreenBeansDe(page);
  await greenBeanActionDe(page, FRAME.kenia, 'Rösten');
  await formOpened(page, /^Röstung$/);
  await schemeApplied(page, testInfo);
  await expect(mask(page)).toBeVisible();
  await check(page, testInfo, 'roast/neu', 'roast-record');

  // More green bean than in stock, a roasted weight over it, seconds over 59, then the order.
  const fill = async (frame: Locator, selector: string, value: string) =>
    frame.locator(selector).first().fill(value);
  await typed(page, /^Rohbohnengewicht/).fill('3000');
  await typed(page, /^Gewicht nach dem Rösten/).fill('3100');
  await typed(page, /^Röstlänge/).pressSequentially('1075');
  await typed(page, /^First-Crack-Minute/).focus();
  await check(page, testInfo, 'roast/hinweise', 'roast-record', {
    onFrame: async (frame) => {
      await fill(frame, '[data-r="green"]', '3000');
      await fill(frame, '[data-r="out"]', '3100');
      await fill(frame, '[data-r="len"]', '10:75');
    },
  });
  await typed(page, /^Röstlänge/).fill('');
  await typed(page, /^Röstlänge/).pressSequentially('700');
  await typed(page, /^First-Crack-Minute/).pressSequentially('800');
  await typed(page, /^Second-Crack-Minute/).focus();
  await check(page, testInfo, 'roast/reihenfolge', 'roast-record', {
    onFrame: async (frame) => {
      await fill(frame, '[data-r="green"]', '3000');
      await fill(frame, '[data-r="out"]', '3100');
      await fill(frame, '[data-r="len"]', '7:00');
      await fill(frame, '[data-r="fc"]', '8:00');
    },
  });

  // The roast type sheet and the copy list "Wird zur Röstbohne".
  await mask(page).locator('#roast-form-type').click();
  await expect(
    page.locator('ion-modal').last().getByRole('heading', { name: 'Rösttyp' }),
  ).toBeVisible();
  await pictures(page, testInfo, {
    name: 'roast/rosttyp',
    screen: 'roast-record',
    onFrame: (frame) => tapInFrame(frame, '[data-a="sheet"][data-v="rtype"]'),
  });
  await page.keyboard.press('Escape');
  await expect(
    page.locator('ion-modal').last().getByRole('heading', { name: 'Rösttyp' }),
  ).toHaveCount(0);
  await mask(page).locator('#roast-form-copy').click();
  await expect(page.getByRole('dialog').last()).toBeVisible();
  await pictures(page, testInfo, {
    name: 'roast/kopierliste',
    screen: 'roast-record',
    onFrame: (frame) => tapInFrame(frame, '[data-v="roastbean"]'),
  });
  await page.keyboard.press('Escape');

  // Saved: the message with what is left of the green bean.
  await typed(page, /^Rohbohnengewicht/).fill('120');
  await typed(page, /^Gewicht nach dem Rösten/).fill('101');
  await typed(page, /^Röstlänge/).fill('9:40');
  await typed(page, /^First-Crack-Minute/).fill('7:55');
  await mask(page).getByRole('button', { name: 'Speichern' }).click();
  await expect(page.locator('ion-toast').last()).toBeVisible();
  await pictures(page, testInfo, {
    name: 'roast/gespeichert',
    screen: 'roast-record',
    onFrame: async (frame) => {
      await fill(frame, '[data-r="green"]', '120');
      await tapInFrame(frame, '.fh .save');
    },
  });
});

test('editing a roast, also with more green bean than in stock', async ({
  page,
}, testInfo) => {
  await editRoast(page, FRAME.kenia);
  await schemeApplied(page, testInfo);
  await expect(mask(page)).toBeVisible();
  await check(page, testInfo, 'roast/edit', 'roast-edit');

  await typed(page, /^Rohbohnengewicht/).fill('3000');
  await typed(page, /^Röstlänge/).focus();
  await check(page, testInfo, 'roast/edit-lager', 'roast-edit', {
    onFrame: (frame) => frame.locator('[data-r="green"]').first().fill('3000'),
  });
});

test('editing the roast of a frozen portion against the concept frame', async ({
  page,
}, testInfo) => {
  await editRoast(page, FRAME.portion, true);
  await schemeApplied(page, testInfo);
  await expect(mask(page)).toBeVisible();
  await check(page, testInfo, 'roast/frozen', 'roast-frozen');
});
