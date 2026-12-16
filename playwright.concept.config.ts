import { homedir } from 'node:os';

import {
  defineConfig,
  devices,
  type PlaywrightTestOptions,
  type Project,
} from '@playwright/test';

import type { HarnessOptions } from './e2e/fixtures';
import base from './playwright.config';

const day = new Date().toISOString().slice(0, 10);
// Set before the workers start: they inherit it.
process.env['CONCEPT_DIR'] ||=
  `${homedir()}/.local/state/bq-concept/${process.env['CONCEPT_LABEL'] ?? day}`;

const SCREENS: Project<PlaywrightTestOptions & HarnessOptions>[] = [
  // iPhone SE (1st gen.), as in the layout projects of playwright.config.ts.
  {
    name: '320-webkit',
    use: {
      ...devices['iPhone 15'],
      viewport: { width: 320, height: 568 },
      screen: { width: 320, height: 568 },
      deviceScaleFactor: 2,
    },
  },
  // The same screen in Chromium, and at 200 % text as the concept draws its 320 frames.
  {
    name: '320-chromium',
    use: {
      ...devices['Pixel 7'],
      viewport: { width: 320, height: 568 },
      screen: { width: 320, height: 568 },
    },
  },
  {
    name: '320-chromium-text200',
    use: {
      ...devices['Pixel 7'],
      viewport: { width: 320, height: 568 },
      screen: { width: 320, height: 568 },
      textSize: '200%',
    },
  },
  {
    name: '390-webkit',
    use: {
      ...devices['iPhone 15'],
      viewport: { width: 390, height: 844 },
      screen: { width: 390, height: 844 },
    },
  },
  {
    name: '390-chromium',
    use: {
      ...devices['Pixel 7'],
      viewport: { width: 390, height: 844 },
      screen: { width: 390, height: 844 },
    },
  },
  {
    name: 'tablet-landscape-chromium',
    use: {
      ...devices['Galaxy Tab S4 landscape'],
      viewport: { width: 1024, height: 768 },
      screen: { width: 1024, height: 768 },
    },
  },
  {
    name: 'tablet-landscape-webkit',
    use: {
      ...devices['iPad (gen 7) landscape'],
      viewport: { width: 1024, height: 768 },
      screen: { width: 1024, height: 768 },
    },
  },
];

/**
 * Concept checks (`pnpm e2e:concept`, locally through `bq-browser-check`): measures a screen of
 * the app and the matching frame of the concept and lists where they differ. Not part of
 * `pnpm e2e`: the specs end in `.concept.ts`. Measures and pictures go to `CONCEPT_DIR`, outside
 * the repository. Each screen runs light and dark; the app follows the scheme with its theme
 * setting on "device" (see e2e/concept/measure.ts).
 */
export default defineConfig<HarnessOptions>({
  ...base,
  testDir: './e2e/concept',
  testMatch: /\.concept\.ts$/,
  outputDir: './test-results/concept',
  reporter: [['list']],
  projects: SCREENS.flatMap((screen) =>
    (['light', 'dark'] as const).map((colorScheme) => ({
      ...screen,
      name: `${screen.name}-${colorScheme}`,
      use: { ...screen.use, colorScheme },
    })),
  ),
});
