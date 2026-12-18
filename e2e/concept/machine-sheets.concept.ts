import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { connectMachine } from '../support/baristamode';
import {
  createPreparationDataSet,
  PREPARATIONS,
  seededPreparation,
  startAppWith,
} from '../support/preparations';
import { SANREMO_URL } from '../support/synthetic-data';
import {
  DIALOG,
  expectSheetMeasured,
  FRAME_BODY,
  type SheetCheck,
} from './sheet';

/**
 * The sheets of the machine page of a Sanremo YOU against the concept: the head against the sheet
 * of the concept, the content against the frame of each mask.
 */

const SHEETS: Record<string, SheetCheck> = {
  address: {
    frame: 'machine-address',
    framePage: true,
    app: {
      field: 'app-machine-address .m-field',
      intro: 'app-machine-address .m-intro',
      primary: 'ion-footer .m-primary',
    },
    inFrame: {
      field: '.bq-field',
      intro: '.bq-field ~ .k9-intro',
      primary: '.bq-actionbar .bq-primary',
    },
  },
  test: {
    frame: 'machine-test',
    app: {
      steps: 'ion-content :is(ul, ol)',
      step: 'ion-content :is(ul, ol) li',
      intro: 'ion-content .m-intro',
      again: 'ion-content .m-btnrow .m-outline',
    },
    inFrame: {
      steps: `${DIALOG} .tlist`,
      step: `${DIALOG} .tlist li`,
      intro: `${DIALOG} .sbody > p.t12`,
      again: `${DIALOG} .btnrow .bq-secondary`,
    },
  },
  disconnect: {
    frame: 'machine-disconnect',
    app: {
      steps: 'ion-content ul',
      step: 'ion-content ul li',
      disconnect: 'ion-content .m-btnrow .m-outline',
      forget: 'ion-content .m-btnrow .m-text',
      intro: 'ion-content .m-intro',
    },
    inFrame: {
      steps: `${DIALOG} .tlist`,
      step: `${DIALOG} .tlist li`,
      disconnect: `${DIALOG} .btnrow .bq-secondary`,
      forget: `${DIALOG} .btnrow .bq-text`,
      intro: `${DIALOG} .sbody > p.t12`,
    },
  },
  stops: {
    frame: 'machine-stops',
    app: {
      card: 'ion-content .m-card',
      row: 'ion-content .m-card .m-row',
      stepper: 'ion-content .m-card .stepper',
      lag: 'ion-content app-lag-card, ion-content .m-card.m-gap',
      primary: 'ion-footer .m-primary',
    },
    inFrame: {
      card: `${FRAME_BODY} .bq-rows`,
      row: `${FRAME_BODY} .bq-rows .bq-row`,
      stepper: `${FRAME_BODY} .bq-stepper`,
      lag: `${FRAME_BODY} .t7-lag`,
      primary: `${DIALOG} :is(.bq-sheet5-foot, .bq-fsheet-foot) .bq-primary`,
    },
  },
  search: {
    frame: 'machine-search',
    framePage: true,
    app: {
      sectionTitle: 'ion-content h2.bq-section-title',
      card: 'ion-content .m-card',
      buttons: 'ion-content .m-btnrow',
      intro: 'ion-content .m-intro',
      primary: 'ion-footer .m-primary',
    },
    inFrame: {
      sectionTitle: '.sc h2.bq-section-title',
      card: '.sc .bq-rows',
      buttons: '.sc .k9-btnrow, .sc .k9-sheetbtns',
      intro: '.sc .k9-intro',
      primary: '.bq-actionbar .bq-primary',
    },
  },
};

/** A Sanremo YOU method whose machine page the app opens at the start. */
async function openMachinePage(page: Page, reachable: boolean): Promise<void> {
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
  if (reachable) {
    await connectMachine(page);
    await page.route(/\/api\/(temperature|pressure)\//, (route) =>
      route.fulfill({
        status: 200,
        json: { tempGroup: 93, coffeeBoiler: 93, steamPressure: 1.5 },
      }),
    );
  } else {
    await page.route(`${SANREMO_URL}/**`, (route) =>
      route.abort('connectionrefused'),
    );
  }
  await startAppWith(page, data);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Sanremo YOU' }),
  ).toBeVisible();
}

test.describe('machine page sheets against the concept', () => {
  test('address', async ({ page }, testInfo) => {
    await openMachinePage(page, true);
    await page.getByRole('button', { name: /^Address/ }).click();
    await expectSheetMeasured(
      page,
      testInfo,
      'machine-address',
      SHEETS['address'],
    );
  });

  test('machine test', async ({ page }, testInfo) => {
    await openMachinePage(page, true);
    await page.getByRole('button', { name: 'Test', exact: true }).click();
    await expectSheetMeasured(page, testInfo, 'machine-test', SHEETS['test']);
  });

  test('disconnect', async ({ page }, testInfo) => {
    await openMachinePage(page, true);
    await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
    await expectSheetMeasured(
      page,
      testInfo,
      'machine-disconnect',
      SHEETS['disconnect'],
    );
  });

  test('stops', async ({ page }, testInfo) => {
    await openMachinePage(page, true);
    await page
      .getByRole('button', { name: /^Program 1/ })
      .first()
      .click();
    // The frame shows the program with the stop switched on; the seeded program has it off.
    await page.locator('app-machine-stop-sheet ion-toggle').first().click();
    await expect(
      page.locator('app-machine-stop-sheet app-stepper').first(),
    ).toBeVisible();
    await expectSheetMeasured(page, testInfo, 'machine-stops', SHEETS['stops']);
  });

  test.describe('a machine that does not answer', () => {
    test.use({
      // The app logs the failed requests, as on a device without the machine nearby.
      allowedConsoleErrors: [
        /ERR_CONNECTION_REFUSED|sanremo\.test|SanremoYOUDevice|Failed to fetch|Load failed/,
      ],
    });

    test('search', async ({ page }, testInfo) => {
      await openMachinePage(page, false);
      await page.getByRole('button', { name: 'Find machine' }).click();
      await expectSheetMeasured(
        page,
        testInfo,
        'machine-search',
        SHEETS['search'],
      );
    });
  });
});
