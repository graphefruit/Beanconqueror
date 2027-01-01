import type { Locator, Page, TestInfo } from '@playwright/test';

import { expect, test } from '../fixtures';
import { SKIPPED_FIRST_RUN_DATA } from '../support/first-run';
import type { NativeBoundary } from '../support/native';
import { NativeError } from '../support/native';
import { openTab } from '../support/navigation';
import { fakeCamera, fakeNfc } from '../support/scan';
import { seedDatabase } from '../support/seed';
import { conceptFile, measure, openFrame, type Targets } from './measure';
import { settledSheet } from './sheet';

/**
 * The AI import (photo page, waiting, problem sheet, foot of "Scan pack") against the frames of
 * the concept. The entry needs Capacitor, so the page is opened through the import flow of the
 * beans page with the camera closed, and its photos and step are set on the component.
 */

interface AngularDevHooks {
  getComponent(element: Element): unknown;
}

/** The frames of the import in frames.json of the concept, by the state each one starts in. */
const FRAMES = {
  zwei: 'ai-import-flow',
  warten: 'ai-import-wait',
  scan: 'ai-import-scan',
  key: 'ai-import-problem',
  antwort: 'ai-import-problem-unreadable',
  setup: 'ai-import-problem-setup',
} as const;
type FrameBase = keyof typeof FRAMES;

const PHOTO_APP: Targets = {
  head: 'app-ai-import ion-header ion-toolbar',
  title: '#ai-import-title',
  close: 'app-ai-import ion-header ion-buttons ion-button',
  column: 'app-ai-import .column',
  lead: 'app-ai-import p.bq-lead',
  empty: 'app-ai-import app-empty-state',
  emptyIcon: 'app-ai-import app-empty-state .picture',
  emptyText: 'app-ai-import app-empty-state h2',
  take: 'app-ai-import app-empty-state ion-button',
  choose: 'app-ai-import app-empty-state .second',
  photosTitle: '#ai-import-photos',
  grid: 'app-ai-import .photos ul',
  tile: 'app-ai-import li.tile',
  picture: 'app-ai-import li.tile .picture',
  bar: 'app-ai-import li.tile .bar',
  number: 'app-ai-import li.tile .bar > span',
  remove: 'app-ai-import button.remove',
  add: 'app-ai-import ion-button.add',
  fullHint: 'app-ai-import .hint.full',
  attachGroup: 'app-ai-import .bq-card.attach',
  attach: 'app-ai-import ion-toggle',
  attachLabel: 'app-ai-import ion-toggle .label-text-wrapper',
  attachKnob: 'app-ai-import ion-toggle .toggle-icon',
  foot: 'app-ai-import ion-footer',
  start: 'app-ai-import ion-footer ion-button',
};
const PHOTO_FRAME: Targets = {
  head: '.k-form > .v7-formhead',
  title: '.k-form .v7-formt',
  close: '.k-form > .v7-formhead .v7-ib',
  column: '.k-form .k-col',
  lead: '.k-lead',
  empty: '.k-empty',
  emptyIcon: '.k-empty > svg',
  emptyText: '.k-empty p',
  take: '.k-empty .v7-pri',
  choose: '.k-empty .v7-out',
  photosTitle: 'h2.v7-sec[id$="-fh"]',
  grid: '.k-grid',
  tile: '.k-grid li.k-tile',
  picture: '.k-tile .k-img',
  bar: '.k-tile .k-tf',
  number: '.k-tile .k-tf > span',
  remove: '.k-tf .v7-ib',
  add: '.k-add',
  fullHint: '.k-col > .k-hint',
  attachGroup: '.k-col > .v7-grp',
  attach: '.k-col > .v7-grp .v7-swrow',
  attachLabel: '.k-col > .v7-grp .v7-swrow > span:first-child',
  attachKnob: '.k-col > .v7-grp .v7-swrow .v7-switch',
  foot: '.k-form > .v7-sheetf',
  start: '.k-form > .v7-sheetf .v7-btn',
};

const WAIT_APP: Targets = {
  head: 'app-ai-import ion-header ion-toolbar',
  title: '#ai-import-title',
  spinner: 'app-ai-import .progress app-busy-mark',
  waitTitle: '#ai-import-wait',
  steps: 'app-ai-import app-step-list',
  step: 'app-ai-import app-step-list li',
  stepName: 'app-ai-import app-step-list li .step',
  stateDone: 'app-ai-import app-step-list li:not(.running) .state',
  stateRunning: 'app-ai-import app-step-list li.running .state',
  hint: 'app-ai-import .progress p',
  foot: 'app-ai-import ion-footer',
  cancel: 'app-ai-import ion-footer ion-button',
};
const WAIT_FRAME: Targets = {
  head: '.k-form > .v7-formhead',
  title: '.k-form .v7-formt',
  spinner: '.k-spin',
  waitTitle: 'h2.v7-pagetitle',
  steps: '.k-steps',
  step: '.k-steps li',
  stepName: '.k-steps li > span:first-child',
  stateDone: '.k-steps .k-st:not(.on)',
  stateRunning: '.k-steps .k-st.on',
  hint: '.k-col .k-hint',
  foot: '.k-form > .v7-sheetf',
  cancel: '.k-form > .v7-sheetf .v7-btn',
};

const SHEET_APP: Targets = {
  sheet: 'ion-modal.bq-sheet:last-of-type .modal-wrapper',
  head: 'app-ai-import-problem-sheet app-sheet-head',
  title: 'app-ai-import-problem-sheet app-sheet-head h1',
  close: 'app-ai-import-problem-sheet app-sheet-head button.close',
  text: '#ai-import-problem-text',
  status: 'app-ai-import-problem-sheet p.small',
  primary: 'app-ai-import-problem-sheet .answers ion-button.bq-primary',
  secondary: 'app-ai-import-problem-sheet .answers ion-button.bq-secondary',
};
const SHEET_FRAME: Targets = {
  sheet: '.v7-sheet',
  head: '.v7-sheet .v7-sheethead',
  title: '.v7-sheet .v7-sheett',
  close: '.v7-sheet .v7-sheethead .v7-ib',
  text: '.v7-sheet .k-p',
  status: '.v7-sheet :is(.k-code, .k-hint)',
  primary: '.v7-sheet .k-btns .v7-pri',
  secondary: '.v7-sheet .k-btns .v7-out',
};

const SCAN_APP: Targets = {
  foot: 'app-bean-scan ion-footer',
  footInner: 'app-bean-scan ion-footer .foot',
  code: 'app-bean-scan ion-footer .foot ion-button.bq-secondary',
  ai: 'app-bean-scan ion-footer .foot ion-button.bq-text',
};
const SCAN_FRAME: Targets = {
  foot: '.k-scanf',
  footInner: '.k-scanf',
  code: '.k-scanf .v7-out',
  ai: '.k-scanf .v7-txt',
};

type Provider = 'cloud' | 'device' | 'unset';

async function startApp(
  page: Page,
  native: NativeBoundary,
  provider: Provider,
  model = 'gpt-4o-mini',
): Promise<void> {
  await native.mockCapacitor('Camera', {
    getPhoto: () => {
      throw new NativeError('User cancelled photos app');
    },
  });
  await page.route('http://bq-photo.test/**', (route) => {
    const n = Number(/(\d)\.svg$/.exec(route.request().url())?.[1] ?? 0);
    return route.fulfill({ contentType: 'image/svg+xml', body: PICTURES[n] });
  });
  await seedDatabase(page, {
    ...SKIPPED_FIRST_RUN_DATA,
    SETTINGS: [
      {
        ...SKIPPED_FIRST_RUN_DATA.SETTINGS[0],
        theme_mode: 'DEVICE',
        ai_provider: provider === 'device' ? 'APPLE_INTELLIGENCE' : 'OPENAI',
        cloud_ai_api_key: provider === 'unset' ? '' : 'sk-test',
        cloud_ai_model: provider === 'unset' ? '' : model,
      },
    ],
  });
  await page.goto('/');
  await openTab(page, 'Beans');
}

/** Pictures of a label, as the frames draw them. */
let PICTURES: string[] = [];

async function openPhotoPage(page: Page, photos: number): Promise<void> {
  await page.evaluate(() => {
    const ng = (window as unknown as { ng: AngularDevHooks }).ng;
    const beans = ng.getComponent(document.querySelector('beans')!) as {
      aiImportFlow: {
        deviceImport: { checkReadiness(): Promise<unknown> };
        run(): Promise<unknown>;
      };
    };
    beans.aiImportFlow.deviceImport.checkReadiness = () =>
      Promise.resolve({ ready: true });
    void beans.aiImportFlow.run();
  });
  await expect(page.locator('#ai-import-title')).toBeVisible();
  if (photos > 0) {
    await page.evaluate((count) => {
      const ng = (window as unknown as { ng: AngularDevHooks }).ng;
      const view = ng.getComponent(
        document.querySelector('app-ai-import')!,
      ) as {
        shots: { set(paths: string[]): void };
      };
      view.shots.set(
        Array.from(
          { length: count },
          (_, i) => `http://bq-photo.test/${i % 3}.svg`,
        ),
      );
    }, photos);
    await expect(page.locator('app-ai-import li.tile img')).toHaveCount(photos);
  }
  await settle(page);
}

/** Waits until the fonts are in and `target` has stopped moving. */
async function still(page: Page, target: Locator): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  let last = '';
  await expect
    .poll(async () => {
      const box = JSON.stringify(await target.boundingBox());
      const same = box === last;
      last = box;
      return same;
    })
    .toBe(true);
}

/** The page on top has come in: the modal on top no longer moves. */
async function settle(page: Page): Promise<void> {
  await still(page, page.locator('ion-modal .modal-wrapper').last());
}

function onPage(page: Page): (fn: string, arg?: unknown) => Promise<void> {
  return (fn, arg) =>
    page.evaluate(
      ([name, value]) => {
        const ng = (window as unknown as { ng: AngularDevHooks }).ng;
        const view = ng.getComponent(
          document.querySelector('app-ai-import')!,
        ) as Record<string, unknown>;
        if (name === 'stage') {
          (view['stage'] as { set(v: unknown): void }).set(value);
        } else if (name === 'key') {
          void (view['showProblem'] as (e: unknown) => Promise<void>).call(
            view,
            { status: 401, message: 'Unauthorized' },
          );
        } else if (name === 'model') {
          void (view['showProblem'] as (e: unknown) => Promise<void>).call(
            view,
            { status: 404, message: 'Not Found' },
          );
        } else if (name === 'unreadable') {
          void (view['showProblem'] as (e: unknown) => Promise<void>).call(
            view,
            new SyntaxError('Unexpected token < in JSON at position 0'),
          );
        }
      },
      [fn, arg] as const,
    );
}

/** Opens the frame at the width, text size and scheme of the project, in `state`. */
async function frame(
  page: Page,
  testInfo: TestInfo,
  state: string,
  base: FrameBase,
): Promise<{ framePage: Page; scope: Locator }> {
  const textScale = testInfo.project.name.includes('text200') ? 2 : 1;
  const { framePage, frame } = await openFrame(page, FRAMES[base], {
    state,
    textScale,
  });
  if (testInfo.project.use.colorScheme === 'dark') {
    // The frames switch their scheme with a control of their own.
    await frame
      .locator('.ctl button[data-k="mode"][data-v="dark"]')
      .evaluate((button) => (button as HTMLElement).click());
  }
  const scope = frame.locator('.ph');
  await still(framePage, scope);
  return { framePage, scope };
}

async function both(
  page: Page,
  testInfo: TestInfo,
  name: string,
  app: Targets,
  inFrame: Targets,
  state: string,
  base: FrameBase,
  every: string[] = [],
): Promise<void> {
  const file = `${name}/${testInfo.project.name}`;
  // Before the measure: its picture stops the animations, which undoes the slide of Ionic's
  // sheets (they keep their place by fill), so later pictures would miss the sheet.
  await page.screenshot({
    path: `${conceptFile(`${file}-view`)}.png`,
    animations: 'allow',
  });
  const measured = await measure(
    page,
    app,
    conceptFile(`${file}-app`),
    [],
    every,
  );
  expect(measured['title'] ?? measured['foot'], 'app measured').toBeTruthy();
  const { scope } = await frame(page, testInfo, state, base);
  await measure(scope, inFrame, conceptFile(`${file}-frame`), [], every);
}

test.beforeEach(async ({ page }) => {
  if (PICTURES.length === 0) {
    const { framePage, frame } = await openFrame(page, FRAMES.zwei, {
      state: 'voll',
    });
    PICTURES = await frame
      .locator('.k-img svg')
      .evaluateAll((svgs) =>
        svgs
          .slice(0, 3)
          .map((svg) =>
            svg.outerHTML.replace(
              '<svg ',
              '<svg xmlns="http://www.w3.org/2000/svg" ',
            ),
          ),
      );
    await framePage.close();
  }
});

test.describe('AI import against the concept', () => {
  test('photo page without a photo', async ({ page, native }, testInfo) => {
    await startApp(page, native, 'cloud');
    await openPhotoPage(page, 0);
    await both(
      page,
      testInfo,
      'photos-0',
      PHOTO_APP,
      PHOTO_FRAME,
      'leer',
      'zwei',
    );
  });

  test('photo page with two photos', async ({ page, native }, testInfo) => {
    await startApp(page, native, 'cloud');
    await openPhotoPage(page, 2);
    await both(
      page,
      testInfo,
      'photos-2',
      PHOTO_APP,
      PHOTO_FRAME,
      'zwei',
      'zwei',
      ['tile'],
    );
  });

  test('photo page with four photos', async ({ page, native }, testInfo) => {
    await startApp(page, native, 'cloud');
    await openPhotoPage(page, 4);
    await both(
      page,
      testInfo,
      'photos-4',
      PHOTO_APP,
      PHOTO_FRAME,
      'voll',
      'zwei',
      ['tile'],
    );
  });

  for (const photos of [1, 2, 3]) {
    test(`"Add photo" beside ${photos} photos is as high as a photo, never cut`, async ({
      page,
      native,
    }, testInfo) => {
      await startApp(page, native, 'cloud');
      await openPhotoPage(page, photos);
      const add = page.locator('app-ai-import ion-button.add');
      const face = add.locator('.face');
      const tile = await page
        .locator('app-ai-import li.tile')
        .first()
        .boundingBox();
      const box = await add.boundingBox();
      if (testInfo.project.name.includes('text200')) {
        // One column at large text: a low tile of its own.
        expect(box!.height).toBeGreaterThanOrEqual(96);
      } else {
        expect(Math.abs(box!.height - tile!.height)).toBeLessThanOrEqual(1);
      }
      const cut = await face.evaluate(
        (element) => element.scrollHeight > element.clientHeight + 1,
      );
      expect(cut).toBe(false);
    });
  }

  test('waiting, cloud', async ({ page, native }, testInfo) => {
    await startApp(page, native, 'cloud');
    await openPhotoPage(page, 2);
    await onPage(page)('stage', 'analyse');
    await expect(page.locator('#ai-import-wait')).toBeVisible();
    await settle(page);
    await both(
      page,
      testInfo,
      'wait-cloud',
      WAIT_APP,
      WAIT_FRAME,
      'warten',
      'warten',
      ['step'],
    );
  });

  test('waiting, device', async ({ page, native }, testInfo) => {
    await startApp(page, native, 'device');
    await openPhotoPage(page, 2);
    await onPage(page)('stage', 'analyse');
    await expect(page.locator('#ai-import-wait')).toBeVisible();
    await settle(page);
    await both(
      page,
      testInfo,
      'wait-device',
      WAIT_APP,
      WAIT_FRAME,
      'geraet',
      'warten',
      ['step'],
    );
  });

  test('problem: key refused', async ({ page, native }, testInfo) => {
    await startApp(page, native, 'cloud');
    await openPhotoPage(page, 2);
    await onPage(page)('key');
    await settledSheet(page);
    await both(
      page,
      testInfo,
      'error-key',
      SHEET_APP,
      SHEET_FRAME,
      'key',
      'key',
      ['status'],
    );
  });

  test('problem: answer not readable', async ({ page, native }, testInfo) => {
    await startApp(page, native, 'cloud');
    await openPhotoPage(page, 2);
    await onPage(page)('unreadable');
    await settledSheet(page);
    await both(
      page,
      testInfo,
      'error-unreadable',
      SHEET_APP,
      SHEET_FRAME,
      'antwort',
      'antwort',
      ['status'],
    );
  });

  test('problem: model not found, long stored model name', async ({
    page,
    native,
  }, testInfo) => {
    await startApp(
      page,
      native,
      'cloud',
      'accounts/fireworks/models/llama-v3p1-405b-instruct-long-context-preview-2026-12-01',
    );
    await openPhotoPage(page, 2);
    await onPage(page)('model');
    await settledSheet(page);
    await both(
      page,
      testInfo,
      'error-model-long',
      SHEET_APP,
      SHEET_FRAME,
      'modell',
      'key',
      ['status'],
    );
  });

  test('scan foot and problem: not set up', async ({
    page,
    native,
  }, testInfo) => {
    await fakeCamera(native);
    await fakeNfc(native, 'none');
    await startApp(page, native, 'unset');
    await page.evaluate(() => {
      const ng = (window as unknown as { ng: AngularDevHooks }).ng;
      const beans = ng.getComponent(document.querySelector('beans')!) as {
        isAiImportAvailable(): boolean;
      };
      // The entry shows only with Capacitor and a provider set up.
      beans.isAiImportAvailable = () => true;
    });
    await page.getByRole('button', { name: /^Scan pack/ }).click();
    await expect(
      page.getByRole('heading', { name: 'Scan pack' }),
    ).toBeVisible();
    await settle(page);
    await both(
      page,
      testInfo,
      'scan-foot',
      SCAN_APP,
      SCAN_FRAME,
      'scan',
      'scan',
    );
    await page.locator('app-bean-scan ion-footer ion-button.bq-text').click();
    await settledSheet(page);
    await both(
      page,
      testInfo,
      'error-setup',
      SHEET_APP,
      SHEET_FRAME,
      'setup',
      'setup',
      ['status'],
    );
  });
});
