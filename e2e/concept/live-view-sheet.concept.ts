import { expect, test } from '../fixtures';
import {
  measureAgainstFrame,
  openLiveView,
  runShot,
  screenKey,
  settle,
} from './live';
import { conceptFile, type Targets } from './measure';

/** The sheet "View" over the running shot against its frame. */

const APP: Targets = {
  sheet: 'app-live-view-sheet',
  sheetHead: 'app-live-view-sheet app-sheet-head',
  sheetTitle: 'app-live-view-sheet app-sheet-head h1',
  close: 'app-live-view-sheet app-sheet-head button.close',
  curvesTitle: 'app-live-view-sheet h2.bq-section-title',
  curvesList: 'app-live-view-sheet ion-list.bq-rows:has(ion-checkbox)',
  curveRow: 'app-live-view-sheet ion-item:has(ion-checkbox)',
  curveSample: 'app-live-view-sheet .sample',
  settingsList:
    'app-live-view-sheet ion-list.bq-rows:has([data-setting="graphOnly"])',
  graphOnly: 'app-live-view-sheet ion-item:has([data-setting="graphOnly"])',
  announce: 'app-live-view-sheet ion-item:has([data-setting="announce"])',
  reference: 'app-live-view-sheet [data-setting="reference"]',
  doubling: 'app-live-view-sheet ion-item:has([data-setting="doubling"])',
  camera: 'app-live-view-sheet ion-item:has([data-setting="camera"])',
};
const IN_FRAME: Targets = {
  sheet: '.bq-sheet5',
  sheetHead: '.bq-sheet5-head',
  sheetTitle: '.bq-sheet5-title',
  close: '.bq-sheet5-x',
  curvesTitle: '.bq-sheet5 fieldset legend',
  curvesList: '.bq-sheet5 fieldset .bq-rows',
  curveRow: '.bq-check-row',
  curveSample: '.bq-lv-swatch',
  settingsList: '.bq-sheet5 .bq-rows.bq-gap',
  graphOnly: '[data-bqlv="graphOnly"]',
  announce: '[data-bqlv="announce"]',
  reference: '[data-bqlv="reference"]',
  doubling: '[data-bqlv="double"]',
  camera: '[data-bqlv="camera"]',
};

test('sheet "View" against the concept frame', async ({ page }, testInfo) => {
  await openLiveView(page, testInfo);
  await runShot(page, 24);
  await page.getByRole('button', { name: 'View', exact: true }).click();
  await expect(page.getByRole('switch', { name: 'Graph only' })).toBeVisible();
  await settle(page, [
    'app-live-view-sheet app-sheet-head',
    'app-live-view-sheet ion-list',
  ]);
  // The picture of `measure` stops Ionic's sheet animation, which moves the sheet out of the
  // screen; this one is taken before.
  await page.screenshot({
    path: conceptFile(`live-view-sheet/${testInfo.project.name}-app-shown.png`),
  });
  // The concept draws the sheet on phones; on tablets it is a centred dialog without a frame.
  const key = screenKey(page, 'live-view-sheet');
  const { app, frame } = await measureAgainstFrame(
    page,
    testInfo,
    'live-view-sheet',
    APP,
    IN_FRAME,
    key.endsWith('tablet') ? null : key,
  );
  expect(app['sheetTitle'], 'the app is measured').not.toBeNull();
  // Scrolled to its end, the last card keeps 16 off the bottom edge of the sheet, as in the frame.
  await page
    .locator('app-live-view-sheet ion-content')
    .evaluate(
      (content: HTMLElement & { scrollToBottom(ms: number): Promise<void> }) =>
        content.scrollToBottom(0),
    );
  const sheetBox = (await page.locator('app-live-view-sheet').boundingBox())!;
  const lastBox = (await page
    .locator('app-live-view-sheet ion-list')
    .last()
    .boundingBox())!;
  expect(
    sheetBox.y + sheetBox.height - (lastBox.y + lastBox.height),
    'space under the last card',
  ).toBeGreaterThanOrEqual(15.5);
  // Without a frame only the app is measured.
  expect(
    frame ? frame['sheetTitle'] : 'no frame',
    'the frame is measured',
  ).not.toBeNull();
});
