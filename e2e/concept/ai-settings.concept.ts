import { writeFileSync } from 'node:fs';

import type { Locator, Page, TestInfo } from '@playwright/test';

import { expect, test } from '../fixtures';
import { SKIPPED_FIRST_RUN_DATA } from '../support/first-run';
import { mainNavItem } from '../support/navigation';
import { seedDatabase } from '../support/seed';
import { compare, type ScreenMeasure } from './compare';
import { conceptFile, measure, openFrame, type Targets } from './measure';
import { diffMetrics, settledSheet, sheetMetrics } from './sheet';

/**
 * "AI bean import" in Profile › Privacy & connections, and its sheets (provider, model,
 * prompt appendix), against the frame k-einst of the concept. The page is measured from the
 * card of the section, so the sections above it in the app do not count; the sheets from their
 * edges.
 */

interface AngularDevHooks {
  getComponent(element: Element): unknown;
}

const MODELS_URL = 'https://api.openai.com/v1/models';
const MODELS = ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-4.1', 'gpt-4o', 'o4-mini'];

const PAGE_APP: Targets = {
  section: 'app-settings-ai app-section-title > *',
  card: 'app-settings-ai ion-list.bq-rows',
  item: 'app-settings-ai ion-list.bq-rows ion-item',
  provider: '[id="ai.provider"]',
  providerName: '[id="ai.provider"] .label',
  providerValue: '[id="ai.provider"] .value',
  providerChevron: '[id="ai.provider"] svg',
  key: 'app-settings-ai ion-item.api-key',
  keyLabel: 'app-settings-ai ion-item.api-key [slot="label"]',
  keyField: 'app-settings-ai ion-item.api-key input',
  keyEnd: 'app-settings-ai .key-end',
  keyToggle: 'app-settings-ai .key-toggle',
  baseUrl: 'ion-input[id="ai.baseUrl"]',
  baseUrlField: 'ion-input[id="ai.baseUrl"] input',
  model: '[id="ai.model"]',
  modelName: '[id="ai.model"] .label',
  modelValue: '[id="ai.model"] .value',
  advanced: 'app-settings-ai app-section-title:nth-of-type(2) > *',
  prompt: '[id="ai.promptAppendix"]',
  promptValue: '[id="ai.promptAppendix"] .value',
};
const PAGE_FRAME: Targets = {
  section: '.v7-main h2.v7-sec',
  card: '.v7-main .v7-grp',
  item: '.v7-main .v7-grp > *',
  provider: '[data-a="anb"]',
  providerName: '[data-a="anb"] .v7-nrn',
  providerValue: '[data-a="anb"] .v7-nrs',
  providerChevron: '[data-a="anb"] > svg',
  key: '.k-keyf',
  keyLabel: '.k-keyf .v7-fl',
  keyField: '.k-keyf .v7-fin',
  keyToggle: '.k-keyf .v7-tb',
  baseUrl: '.v7-main .v7-field:not(.k-keyf)',
  baseUrlField: '.v7-main .v7-field:not(.k-keyf) .v7-fin',
  model: '[data-a="mod"]',
  modelName: '[data-a="mod"] .v7-nrn',
  modelValue: '[data-a="mod"] .v7-nrs',
  advanced: '.v7-col > h2.v7-sec:nth-of-type(2)',
  prompt: '[data-a="prompt"]',
  promptValue: '[data-a="prompt"] .v7-nrs',
};

const SHEET_APP_BASE: Targets = {
  sheet: 'ion-modal.bq-sheet:last-of-type .modal-wrapper',
  head: 'ion-modal.bq-sheet:last-of-type app-sheet-head',
  title: 'ion-modal.bq-sheet:last-of-type app-sheet-head h1',
  close: 'ion-modal.bq-sheet:last-of-type app-sheet-head button.close',
  foot: 'ion-modal.bq-sheet:last-of-type ion-footer',
};
const SHEET_FRAME_BASE: Targets = {
  sheet: '.v7-sheet',
  head: '.v7-sheet .v7-sheethead',
  title: '.v7-sheet .v7-sheett',
  close: '.v7-sheet .v7-x',
  foot: '.v7-sheet .v7-sheetf',
};

const PROVIDER_APP: Targets = {
  ...SHEET_APP_BASE,
  group: 'app-choice-sheet h2.bq-section-title',
  card: 'app-choice-sheet ion-list',
  row: 'app-choice-sheet ion-item',
  radio: 'app-choice-sheet ion-radio',
  name: 'app-choice-sheet ion-radio .label',
  hint: 'app-choice-sheet ion-radio .hint',
};
const PROVIDER_FRAME: Targets = {
  ...SHEET_FRAME_BASE,
  group: '.v7-sheet h3.v7-sec',
  card: '.v7-sheet .v7-grp',
  row: '.v7-sheet .v7-radrow',
  radio: '.v7-sheet .v7-radio',
  name: '.v7-sheet .v7-rrn',
  hint: '.v7-sheet .v7-rrs',
};

const MODEL_APP: Targets = {
  ...SHEET_APP_BASE,
  provider: 'app-cloud-model-picker .provider',
  search: 'app-cloud-model-picker ion-searchbar',
  searchField: 'app-cloud-model-picker ion-searchbar input',
  list: 'app-cloud-model-picker ion-list.bq-choice',
  row: 'app-cloud-model-picker ion-list.bq-choice ion-item',
  name: 'app-cloud-model-picker ion-radio .label',
  id: 'app-cloud-model-picker ion-radio .hint',
  loading: 'app-cloud-model-picker .loading',
  spinner: 'app-cloud-model-picker ion-spinner',
  state: 'app-cloud-model-picker p.state:not(.loading)',
  field: 'app-cloud-model-picker ion-input',
  fieldLabel: 'app-cloud-model-picker ion-input .label-text-wrapper',
  fieldInput: 'app-cloud-model-picker ion-input input',
  typeRow: 'app-cloud-model-picker ion-item[button]',
  apply: 'ion-modal.bq-sheet:last-of-type ion-footer ion-button',
};
const MODEL_FRAME: Targets = {
  ...SHEET_FRAME_BASE,
  provider: '.v7-sheet .v7-sheets',
  search: '.v7-sheet .v7-search',
  searchField: '.v7-sheet .v7-search input',
  list: '.v7-sheet .k-ml',
  row: '.v7-sheet .v7-radrow',
  name: '.v7-sheet .v7-rrn',
  id: '.v7-sheet .v7-rrs',
  loading: '.v7-sheet .k-load',
  spinner: '.v7-sheet .k-spin',
  state: '.v7-sheet .v7-sheetb > p.k-p',
  field: '.v7-sheet label.v7-field',
  fieldLabel: '.v7-sheet label.v7-field .v7-fl',
  fieldInput: '.v7-sheet label.v7-field input',
  apply: '.v7-sheet .v7-sheetf .v7-btn',
};

const PROMPT_APP: Targets = {
  ...SHEET_APP_BASE,
  card: 'app-ai-prompt-sheet ion-list',
  field: 'app-ai-prompt-sheet ion-item',
  label: 'app-ai-prompt-sheet ion-textarea .label-text-wrapper',
  textarea: 'app-ai-prompt-sheet textarea',
  hint: 'app-ai-prompt-sheet ion-textarea .helper-text',
  done: 'ion-modal.bq-sheet:last-of-type ion-footer ion-button',
};
const PROMPT_FRAME: Targets = {
  ...SHEET_FRAME_BASE,
  card: '.v7-sheet .v7-grp',
  field: '.v7-sheet .v7-field',
  label: '.v7-sheet .v7-fl',
  textarea: '.v7-sheet textarea',
  hint: '.v7-sheet .k-hint',
  done: '.v7-sheet .v7-sheetf .v7-btn',
};

interface Stored {
  ai_provider: string;
  cloud_ai_api_key?: string;
  cloud_ai_model?: string;
  cloud_ai_base_url?: string;
  cloud_ai_prompt_appendix?: string | null;
}

const CLOUD: Stored = {
  ai_provider: 'OPENAI',
  cloud_ai_api_key: 'sk-proj-4fTq9xV2abcd7Qx2',
  cloud_ai_model: 'gpt-4o-mini',
};

async function startApp(
  page: Page,
  stored: Stored,
  models: 'list' | 'empty' | 'hang' | 'refused' = 'list',
): Promise<void> {
  await page.route(MODELS_URL, async (route) => {
    if (models === 'hang') {
      return; // never answered: the sheet keeps loading
    }
    if (models === 'refused') {
      return route.fulfill({
        status: 401,
        json: { error: { message: 'Incorrect API key provided' } },
      });
    }
    return route.fulfill({
      json: {
        data: models === 'empty' ? [] : MODELS.map((id) => ({ id })),
      },
    });
  });
  await seedDatabase(page, {
    ...SKIPPED_FIRST_RUN_DATA,
    SETTINGS: [
      {
        ...SKIPPED_FIRST_RUN_DATA.SETTINGS[0],
        theme_mode: 'DEVICE',
        language: 'de',
        ...stored,
      },
    ],
  });
  await page.goto('/');
  // Through the profile as users go; on a wide tablet the group opens beside the hub.
  const tab = mainNavItem(page, 'Profil');
  await expect(async () => {
    await tab.click();
    await expect(page).toHaveURL(/\/home\/profile$/, { timeout: 2000 });
  }).toPass();
  await page
    .locator('app-profile')
    .getByRole('button', { name: /^Datenschutz & Verbindungen/ })
    .first()
    .click();
  await expect(page.locator('[id="ai.provider"]')).toBeVisible();
  await page
    .locator('app-settings-ai app-section-title')
    .first()
    .evaluate((title) => title.scrollIntoView({ block: 'start' }));
  await still(page, page.locator('[id="ai.provider"]'));
}

/** The device offers its own model, as an iPhone with Apple Intelligence does. */
async function offerOnDevice(page: Page): Promise<void> {
  await page.evaluate(() => {
    const ng = (window as unknown as { ng: AngularDevHooks }).ng;
    const view = ng.getComponent(
      document.querySelector('app-settings-ai')!,
    ) as {
      onDeviceAi: { state: { set(v: unknown): void } };
    };
    view.onDeviceAi.state.set({ appleIntelligence: true, geminiNano: false });
  });
}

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

async function frame(
  page: Page,
  testInfo: TestInfo,
  state: string,
  afterOpen?: (frame: Locator) => Promise<void>,
): Promise<Locator> {
  const textScale = testInfo.project.name.includes('text200') ? 2 : 1;
  const { framePage, frame: shown } = await openFrame(page, 'ai-settings', {
    state,
    textScale,
  });
  if (testInfo.project.use.colorScheme === 'dark') {
    await shown
      .locator('.ctl button[data-k="mode"][data-v="dark"]')
      .evaluate((button) => (button as HTMLElement).click());
  }
  if (afterOpen) {
    await afterOpen(shown);
  }
  const scope = shown.locator('.ph');
  await still(framePage, scope);
  return scope;
}

/** Every length from the top left corner of `anchor`, so the page around it does not count. */
function from(measured: ScreenMeasure, anchor: string): ScreenMeasure {
  const origin = measured[anchor];
  if (!origin) {
    return measured;
  }
  return Object.fromEntries(
    Object.entries(measured).map(([name, m]) => [
      name,
      m && {
        ...m,
        x: Math.round((m.x - origin.x) * 10) / 10,
        y: Math.round((m.y - origin.y) * 10) / 10,
      },
    ]),
  );
}

async function pageAgainstFrame(
  page: Page,
  testInfo: TestInfo,
  name: string,
  state: string,
): Promise<void> {
  const file = `ai-settings/${name}/${testInfo.project.name}`;
  await page.screenshot({ path: `${conceptFile(`${file}-view`)}.png` });
  const app = await measure(
    page,
    PAGE_APP,
    conceptFile(`${file}-app`),
    [],
    ['item', 'section', 'card'],
  );
  expect(app['provider'], 'app measured').toBeTruthy();
  const scope = await frame(page, testInfo, state);
  const drawn = await measure(
    scope,
    PAGE_FRAME,
    conceptFile(`${file}-frame`),
    [],
    ['item', 'section', 'card'],
  );
  const deviations = compare(from(app, 'card'), from(drawn, 'card'));
  writeFileSync(
    conceptFile(`${file}-deviations.json`),
    `${JSON.stringify(deviations, null, 2)}\n`,
  );
}

async function sheetAgainstFrame(
  page: Page,
  testInfo: TestInfo,
  name: string,
  state: string,
  app: Targets,
  inFrame: Targets,
  every: string[],
  afterOpen?: (frame: Locator) => Promise<void>,
): Promise<void> {
  const file = `ai-settings/${name}/${testInfo.project.name}`;
  await page.screenshot({
    path: `${conceptFile(`${file}-view`)}.png`,
    animations: 'allow',
  });
  const measuredApp = await measure(
    page,
    app,
    conceptFile(`${file}-app`),
    [],
    every,
  );
  expect(measuredApp['title'], 'app measured').toBeTruthy();
  const scope = await frame(page, testInfo, state, afterOpen);
  const measuredFrame = await measure(
    scope,
    inFrame,
    conceptFile(`${file}-frame`),
    [],
    every,
  );
  const deviations = diffMetrics(
    sheetMetrics(measuredApp),
    sheetMetrics(measuredFrame),
  );
  writeFileSync(
    conceptFile(`${file}-deviations.json`),
    `${JSON.stringify(deviations, null, 2)}\n`,
  );
}

async function openRow(page: Page, id: string): Promise<void> {
  await page.locator(`[id="${id}"]`).click();
  await settledSheet(page);
}

/** Only on one screen: the stored data cases are pictures, not measures. */
function storedDataOnly(testInfo: TestInfo): void {
  test.skip(
    !/^(390-chromium|320-chromium-text200)/.test(testInfo.project.name),
    'stored data cases on two screens only',
  );
}

test.describe('AI bean import settings against the concept', () => {
  test('cloud provider', async ({ page }, testInfo) => {
    await startApp(page, CLOUD);
    await pageAgainstFrame(page, testInfo, 'cloud', 'cloud');
  });

  test('on-device provider', async ({ page }, testInfo) => {
    await startApp(page, { ai_provider: 'APPLE_INTELLIGENCE' });
    await offerOnDevice(page);
    await pageAgainstFrame(page, testInfo, 'device', 'device');
  });

  test('switched off', async ({ page }, testInfo) => {
    await startApp(page, { ai_provider: 'NO_PROVIDER' });
    await pageAgainstFrame(page, testInfo, 'off', 'aus');
  });

  test('own endpoint', async ({ page }, testInfo) => {
    await startApp(page, {
      ...CLOUD,
      ai_provider: 'CUSTOM',
      cloud_ai_base_url: 'https://llm.example.org/v1',
    });
    await pageAgainstFrame(page, testInfo, 'custom', 'eigen');
  });

  test('provider sheet, grouped', async ({ page }, testInfo) => {
    await startApp(page, CLOUD);
    await offerOnDevice(page);
    await openRow(page, 'ai.provider');
    await sheetAgainstFrame(
      page,
      testInfo,
      'sheet-provider',
      'anb',
      PROVIDER_APP,
      PROVIDER_FRAME,
      ['group', 'card', 'row', 'hint'],
    );
  });

  test('model sheet, list', async ({ page }, testInfo) => {
    await startApp(page, CLOUD);
    await openRow(page, 'ai.model');
    await expect(page.getByRole('radio', { name: 'o4-mini' })).toBeVisible();
    await sheetAgainstFrame(
      page,
      testInfo,
      'sheet-model',
      'mod',
      MODEL_APP,
      MODEL_FRAME,
      ['row'],
    );
  });

  test('model sheet, loading', async ({ page }, testInfo) => {
    await startApp(page, CLOUD, 'hang');
    await openRow(page, 'ai.model');
    await expect(page.locator('app-cloud-model-picker .loading')).toBeVisible();
    await sheetAgainstFrame(
      page,
      testInfo,
      'sheet-model-loading',
      'laedt',
      MODEL_APP,
      MODEL_FRAME,
      [],
    );
  });

  test.describe('refused', () => {
    test.use({
      allowedConsoleErrors: [/^Failed to load resource: .* status of 401/],
    });

    test('model sheet, list cannot be loaded', async ({ page }, testInfo) => {
      await startApp(page, CLOUD, 'refused');
      await openRow(page, 'ai.model');
      await expect(
        page.locator('app-cloud-model-picker ion-input'),
      ).toBeVisible();
      await sheetAgainstFrame(
        page,
        testInfo,
        'sheet-model-failed',
        'mfehler',
        MODEL_APP,
        MODEL_FRAME,
        [],
      );
    });
  });

  test('model sheet, no model found', async ({ page }, testInfo) => {
    await startApp(page, CLOUD);
    await openRow(page, 'ai.model');
    await page
      .locator('app-cloud-model-picker ion-searchbar input')
      .fill('zzz');
    await expect(page.locator('app-cloud-model-picker p.state')).toBeVisible();
    await sheetAgainstFrame(
      page,
      testInfo,
      'sheet-model-none',
      'mod',
      MODEL_APP,
      MODEL_FRAME,
      [],
      async (shown) => {
        const search = shown.locator('.v7-sheet .v7-search input');
        await search.fill('zzz');
        await expect(shown.locator('.v7-sheet p.k-p')).toBeVisible();
      },
    );
  });

  test('prompt appendix sheet', async ({ page }, testInfo) => {
    await startApp(page, CLOUD);
    await openRow(page, 'ai.promptAppendix');
    await sheetAgainstFrame(
      page,
      testInfo,
      'sheet-prompt',
      'prompt',
      PROMPT_APP,
      PROMPT_FRAME,
      [],
    );
  });
});

test.describe('AI bean import settings with stored data', () => {
  test('no model stored, long prompt appendix', async ({ page }, testInfo) => {
    storedDataOnly(testInfo);
    await startApp(page, {
      ...CLOUD,
      cloud_ai_model: '',
      cloud_ai_prompt_appendix:
        'Das Röstdatum steht als TT.MM.JJ auf der Rückseite, das Gewicht in Gramm.\nZweite Zeile.',
    });
    const file = `ai-settings/stored-empty-model-long-prompt/${testInfo.project.name}`;
    await page.screenshot({ path: `${conceptFile(file)}.png` });
    await expect(page.locator('[id="ai.model"]')).toHaveAccessibleName(
      'Modell, Nicht gewählt',
    );
  });

  test('prompt appendix null', async ({ page }, testInfo) => {
    storedDataOnly(testInfo);
    await startApp(page, { ...CLOUD, cloud_ai_prompt_appendix: null });
    await page.screenshot({
      path: `${conceptFile(`ai-settings/stored-prompt-null/${testInfo.project.name}`)}.png`,
    });
    await expect(page.locator('[id="ai.promptAppendix"]')).toHaveAccessibleName(
      'Prompt-Anhang, Leer',
    );
    await openRow(page, 'ai.promptAppendix');
    await expect(page.locator('app-ai-prompt-sheet textarea')).toHaveValue('');
  });

  test('stored model the provider no longer lists', async ({
    page,
  }, testInfo) => {
    storedDataOnly(testInfo);
    await startApp(page, { ...CLOUD, cloud_ai_model: 'gpt-4-old' });
    await openRow(page, 'ai.model');
    await expect(page.getByRole('radio', { name: 'o4-mini' })).toBeVisible();
    await page.screenshot({
      path: `${conceptFile(`ai-settings/stored-old-model/${testInfo.project.name}`)}.png`,
      animations: 'allow',
    });
    await expect(page.getByRole('radio', { checked: true })).toHaveCount(0);
  });

  test('on-device provider stored on a device without it', async ({
    page,
  }, testInfo) => {
    storedDataOnly(testInfo);
    await startApp(page, { ai_provider: 'GEMINI_NANO' });
    await page.screenshot({
      path: `${conceptFile(`ai-settings/stored-device-unable/${testInfo.project.name}`)}.png`,
    });
    await expect(page.locator('[id="ai.provider"]')).toHaveAccessibleName(
      'Anbieter, Gemini Nano',
    );
    await openRow(page, 'ai.provider');
    await page.screenshot({
      path: `${conceptFile(`ai-settings/stored-device-unable-sheet/${testInfo.project.name}`)}.png`,
      animations: 'allow',
    });
  });
});
