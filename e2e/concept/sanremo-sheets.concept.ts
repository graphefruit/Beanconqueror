import type { ClipboardPlugin } from '@capacitor/clipboard';
import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { connectMachine } from '../support/baristamode';
import {
  createPreparationDataSet,
  PREPARATIONS,
  seededPreparation,
  startAppWith,
} from '../support/preparations';
import {
  connectYoumodMachine,
  openProfiles,
  sanremoDataSet,
  sanremoSheet,
} from '../support/sanremo-profiles';
import { SANREMO_URL } from '../support/synthetic-data';
import {
  DIALOG,
  expectSheetMeasured,
  FRAME_BODY,
  type SheetCheck,
} from './sheet';

/**
 * The sheets of a Sanremo YOU against the concept: temperatures and the time window of the machine
 * page, and the sheets of its profiles (value, stage, end condition, load, overwrite, share,
 * profile from link). The head against the sheet of the concept, the content against the frame
 * of each mask; value and end condition have no frame of their own.
 */

const APP_BODY = 'ion-content .sr-body';
const APP_PRIMARY = 'ion-footer .bq-primary';
const FRAME_PRIMARY = `${DIALOG} :is(.bq-sheet5-foot, .bq-fsheet-foot) .bq-primary`;
const FRAME_SECONDARY = `${DIALOG} :is(.bq-sheet5-foot, .bq-fsheet-foot) :is(.bq-secondary, .bq-danger)`;

const SHEETS: Record<string, SheetCheck> = {
  temperatures: {
    frame: 'sanremo-temperatures',
    app: {
      rows: `${APP_BODY} ion-list.bq-rows`,
      row: `${APP_BODY} ion-list.bq-rows ion-item`,
      note: `${APP_BODY} .sr-note`,
      primary: APP_PRIMARY,
    },
    inFrame: {
      rows: `${FRAME_BODY} .bq-rows`,
      row: `${FRAME_BODY} .bq-rows .bq-row`,
      note: `${FRAME_BODY} .bq-note`,
      primary: FRAME_PRIMARY,
    },
  },
  window: {
    frame: 'sanremo-window',
    app: {
      rows: `${APP_BODY} ion-list.bq-rows`,
      row: `${APP_BODY} ion-list.bq-rows ion-item`,
      days: `${APP_BODY} .days`,
      sectionTitle: `${APP_BODY} h2.bq-section-title`,
      primary: APP_PRIMARY,
      secondary: 'ion-footer .danger',
    },
    inFrame: {
      rows: `${FRAME_BODY} .bq-rows`,
      row: `${FRAME_BODY} .bq-rows .bq-row`,
      days: `${FRAME_BODY} .bq-chips`,
      sectionTitle: `${FRAME_BODY} h2.bq-section-title`,
      primary: FRAME_PRIMARY,
      secondary: FRAME_SECONDARY,
    },
  },
  value: {
    frame: null,
    app: {
      rows: `${APP_BODY} ion-list.bq-rows`,
      note: `${APP_BODY} .sr-note`,
      primary: APP_PRIMARY,
    },
    inFrame: {},
  },
  stage: {
    frame: 'sanremo-stage',
    app: {
      sectionTitle: `${APP_BODY} h2.bq-section-title`,
      rows: `${APP_BODY} ion-list.bq-rows`,
      row: `${APP_BODY} ion-list.bq-rows ion-item`,
      note: `${APP_BODY} .sr-note`,
      primary: APP_PRIMARY,
    },
    inFrame: {
      sectionTitle: `${FRAME_BODY} h2.bq-section-title`,
      rows: `${FRAME_BODY} .bq-rows`,
      row: `${FRAME_BODY} .bq-rows .bq-radio-row, ${FRAME_BODY} .bq-rows .bq-row`,
      note: `${FRAME_BODY} .bq-note`,
      primary: FRAME_PRIMARY,
    },
  },
  exit: {
    frame: null,
    app: {
      rows: `${APP_BODY} ion-list.bq-rows`,
      row: `${APP_BODY} ion-list.bq-rows ion-item`,
      primary: APP_PRIMARY,
    },
    inFrame: {},
  },
  upload: {
    frame: 'sanremo-upload',
    app: {
      intro: `${APP_BODY} .sr-text`,
      rows: `${APP_BODY} ion-list.bq-rows`,
      row: `${APP_BODY} ion-list.bq-rows ion-item`,
      note: `${APP_BODY} .sr-note`,
      primary: APP_PRIMARY,
    },
    inFrame: {
      intro: `${FRAME_BODY} .k9-sheettext`,
      rows: `${FRAME_BODY} .bq-rows`,
      row: `${FRAME_BODY} .bq-rows .bq-radio-row, ${FRAME_BODY} .bq-rows .bq-row`,
      note: `${FRAME_BODY} .bq-note`,
      primary: FRAME_PRIMARY,
    },
  },
  confirm: {
    frame: 'sanremo-confirm',
    app: {
      intro: `${APP_BODY} .sr-text`,
      primary: APP_PRIMARY,
      secondary: 'ion-footer .bq-secondary',
    },
    inFrame: {
      intro: `${FRAME_BODY} .k9-sheettext`,
      primary: FRAME_PRIMARY,
      secondary: FRAME_SECONDARY,
    },
  },
  share: {
    frame: 'sanremo-share',
    app: {
      intro: `${APP_BODY} .sr-text`,
      qr: `${APP_BODY} .qr`,
      rows: `${APP_BODY} ion-list.bq-rows`,
      row: `${APP_BODY} ion-list.bq-rows ion-item`,
      note: `${APP_BODY} .sr-note`,
    },
    inFrame: {
      intro: `${FRAME_BODY} .k9-sheettext`,
      qr: `${FRAME_BODY} .k9-qr`,
      rows: `${FRAME_BODY} .bq-rows`,
      row: `${FRAME_BODY} .bq-rows .bq-row`,
      note: `${FRAME_BODY} .bq-note`,
    },
  },
  import: {
    frame: 'sanremo-import',
    app: {
      intro: `${APP_BODY} .sr-text`,
      curve: `${APP_BODY} .curve`,
      rows: `${APP_BODY} ion-list.bq-rows`,
      row: `${APP_BODY} ion-list.bq-rows ion-item`,
      note: `${APP_BODY} .sr-note`,
      primary: APP_PRIMARY,
      secondary: 'ion-footer .bq-secondary',
    },
    inFrame: {
      intro: `${FRAME_BODY} .k9-sheettext`,
      curve: `${FRAME_BODY} .k9-curve`,
      rows: `${FRAME_BODY} .bq-rows`,
      row: `${FRAME_BODY} .bq-rows .bq-row`,
      note: `${FRAME_BODY} .bq-note`,
      primary: FRAME_PRIMARY,
      secondary: FRAME_SECONDARY,
    },
  },
};

/** The machine page of a Sanremo YOU that answers, with its boiler values and one time window. */
async function openMachinePage(page: Page): Promise<void> {
  const data = createPreparationDataSet();
  seededPreparation(data, PREPARATIONS.espresso).connectedPreparationDevice = {
    type: 'SANREMO_YOU',
    url: SANREMO_URL,
    bluetoothId: '',
    bluetoothName: '',
    customParams: {},
  };
  // Follows the browser's colour scheme, which each project sets.
  Object.assign(data.SETTINGS[0], { startup_view: '4', theme_mode: 'DEVICE' });
  await connectMachine(page);
  await page.route(/\/api\/(temperature|pressure)\//, (route) =>
    route.fulfill({
      status: 200,
      json: { tempGroup: 93, coffeeBoiler: 93, steamPressure: 1.5 },
    }),
  );
  await page.route(/\/api\/scheduler$/, (route) =>
    route.fulfill({
      status: 200,
      json: {
        enabled: 1,
        slot1: {
          onHH: 6,
          onMM: 45,
          offHH: 9,
          offMM: 30,
          maskDays: 31,
          ecoMode: 1,
        },
      },
    }),
  );
  await startAppWith(page, data);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Set up machine' }),
  ).toBeVisible();
}

/** A new own profile of a Sanremo YOU with the custom firmware, opened. */
async function openNewProfile(page: Page): Promise<void> {
  await connectYoumodMachine(page);
  const { data, machine } = sanremoDataSet();
  Object.assign(data.SETTINGS[0], { theme_mode: 'DEVICE' });
  await openProfiles(page, data, machine);
  await page.getByRole('button', { name: 'New profile' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'New profile' }),
  ).toBeVisible();
}

function openLink(page: Page, url: string): Promise<void> {
  return page.evaluate((link) => {
    const ng = (
      window as unknown as { ng: { getComponent(e: Element): unknown } }
    ).ng;
    const app = ng.getComponent(document.querySelector('app-root')!) as {
      intentHandlerService: { openLink(url: string): void };
    };
    app.intentHandlerService.openLink(link);
  }, url);
}

test.describe('Sanremo YOU sheets against the concept', () => {
  // Each sheet opens two pages of the concept beside the app.
  test.describe.configure({ timeout: 60_000 });

  test('temperatures', async ({ page }, testInfo) => {
    await openMachinePage(page);
    const row = page
      .locator(
        'app-machine-sanremo-section app-open-row button[aria-haspopup="dialog"]',
      )
      .first();
    await expect(row).toBeVisible();
    await row.click();
    await expectSheetMeasured(
      page,
      testInfo,
      'sanremo-temperatures',
      SHEETS['temperatures'],
    );
  });

  test('time window', async ({ page }, testInfo) => {
    await openMachinePage(page);
    await page.getByRole('button', { name: /^Schedule/ }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Schedule' }),
    ).toBeVisible();
    await page.locator('ion-content ion-item[button]').first().click();
    await expectSheetMeasured(
      page,
      testInfo,
      'sanremo-window',
      SHEETS['window'],
    );
  });

  test('value', async ({ page }, testInfo) => {
    await openNewProfile(page);
    await page.locator('ion-item[data-field]').first().click();
    await expectSheetMeasured(page, testInfo, 'sanremo-value', SHEETS['value']);
  });

  test('stage', async ({ page }, testInfo) => {
    await openNewProfile(page);
    await page.getByRole('button', { name: /^Stage 1,/ }).click();
    await expectSheetMeasured(page, testInfo, 'sanremo-stage', SHEETS['stage']);
  });

  test('end condition', async ({ page }, testInfo) => {
    await openNewProfile(page);
    await page.getByRole('button', { name: /^Stage 1,/ }).click();
    await page
      .locator('app-sr-stage-sheet ion-item[aria-haspopup="dialog"]')
      .first()
      .click();
    await expect(page.locator('app-sr-exit-sheet')).toBeVisible();
    await expectSheetMeasured(page, testInfo, 'sanremo-exit', SHEETS['exit']);
  });

  // One sheet per test: the app is not touched after the pages of the concept were open.
  test('load onto the machine', async ({ page }, testInfo) => {
    await openNewProfile(page);
    await page.getByRole('button', { name: 'Load onto the machine' }).click();
    await expectSheetMeasured(
      page,
      testInfo,
      'sanremo-upload',
      SHEETS['upload'],
    );
  });

  test('overwrite', async ({ page }, testInfo) => {
    await openNewProfile(page);
    await page.getByRole('button', { name: 'Load onto the machine' }).click();
    await sanremoSheet(page, 'upload')
      .getByRole('button', { name: 'Load onto P1' })
      .click();
    await expect(
      page.getByRole('dialog', { name: 'Overwrite P1?' }),
    ).toBeVisible();
    await expectSheetMeasured(
      page,
      testInfo,
      'sanremo-confirm',
      SHEETS['confirm'],
    );
  });

  test('share', async ({ page }, testInfo) => {
    await openNewProfile(page);
    await page.getByRole('button', { name: 'Share profile' }).click();
    await expectSheetMeasured(page, testInfo, 'sanremo-share', SHEETS['share']);
  });

  test('profile from link', async ({ page, native }, testInfo) => {
    const copied: string[] = [];
    await native.mockCapacitor<ClipboardPlugin>('Clipboard', {
      write: ({ string }) => {
        copied.push(string ?? '');
      },
    });
    await openNewProfile(page);
    await page.getByRole('button', { name: 'Share profile' }).click();
    const share = sanremoSheet(page, 'share');
    await share.getByRole('button', { name: /^Copy link/ }).click();
    await expect.poll(() => copied.length).toBe(1);
    await share.getByRole('button', { name: 'Close' }).click();
    await expect(share).toHaveCount(0);

    await openLink(page, copied[0]);
    await expect(
      page.getByRole('dialog', { name: 'Profile from link' }),
    ).toBeVisible();
    await expectSheetMeasured(
      page,
      testInfo,
      'sanremo-import',
      SHEETS['import'],
    );
  });
});
