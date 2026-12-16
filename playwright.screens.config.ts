import { defineConfig } from '@playwright/test';

import base from './playwright.config';

/**
 * Screenshots of a screen before and after a rebuild that must not change its look
 * (`pnpm e2e:screens`). Not part of `pnpm e2e`: the specs end in `.screens.ts`, and the pictures
 * depend on the machine's fonts and graphics, so they are kept outside the repository, in
 * `SCREENS_DIR`. Take the references with `--update-snapshots` before the change; afterwards the
 * same run fails on any pixel that differs.
 */
export default defineConfig({
  ...base,
  testDir: './e2e/screens',
  testMatch: /\.screens\.ts$/,
  outputDir: './test-results/screens',
  snapshotPathTemplate: `${process.env['SCREENS_DIR'] ?? 'screens'}/{testFileName}/{arg}{ext}`,
  reporter: [['list']],
  // A run of many pictures, each taken until two in a row are the same.
  timeout: 120_000,
  expect: {
    toHaveScreenshot: {
      maxDiffPixels: 0,
      threshold: 0,
      // Fast-forwarding Ionic's sheet animations leaves a sheet unshown; a picture is taken
      // once two in a row are the same, which is after the animation.
      animations: 'allow',
      caret: 'hide',
    },
  },
  projects: [base.projects![0]],
});
