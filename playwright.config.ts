import { defineConfig, devices } from '@playwright/test';

import type { HarnessOptions } from './e2e/fixtures';
import { NEW_BREW, WAITING_BROWSER_SPECS } from './e2e/tools/new-brew';

const PORT = Number(process.env['E2E_PORT'] ?? 4300);
const BASE_URL = `http://localhost:${PORT}`;
const isCI = !!process.env['CI'];
// Set before the workers start: they inherit it, so expected dates use the browser's zone.
const TIME_ZONE = (process.env['TZ'] ||= 'Europe/Berlin');
const TABLET_SPECS = /tablet\.spec\.ts$/;
const PHONE_LANDSCAPE_SPECS = /phone-landscape\.spec\.ts$/;
// Lists whose scroller narrows once a classic scrollbar appears.
const SCROLLBAR_SPECS = /brew-list\.spec\.ts$/;
// Names, roles, focus and announcements also run in WebKit: VoiceOver on iOS reads what Safari exposes.
// Layout rules on the smallest phone; they run only in the layout projects below.
const LAYOUT_SPECS = /\.layout\.spec\.ts$/;
// iPhone SE (1st gen.) is the narrowest supported screen. The iPhone 15 keeps a current Safari
// user agent: the SE's own one is iOS 10.
const SMALLEST_PHONE = {
  ...devices['iPhone 15'],
  viewport: { width: 320, height: 568 },
  screen: { width: 320, height: 568 },
  deviceScaleFactor: 2,
};
const A11Y_SPECS =
  /(a11y|accessibility|announcements|keyboard-focus|reading-order)[\w.-]*\.spec\.ts$/;
// Also the period with a calendar in a sheet: WebKit moves focus there as the calendar closes,
// which once sent focus back and forth until the call stack overflowed.
// Also the row of a bag just bought: WebKit keeps no place while the rows above are measured.
const WEBKIT_SPECS = [
  A11Y_SPECS,
  /\/statistic\.spec\.ts$/,
  /\/bean-rebuy\.spec\.ts$/,
];
// A build holds one of two brew forms (e2e/tools/new-brew.ts). The specs of the new one alone end in
// .new.spec.ts, and on its build those are left out that it cannot pass yet.
const SPECS_OF_OTHER_FORM = NEW_BREW
  ? WAITING_BROWSER_SPECS.map((spec) => `**/${spec}`)
  : [/\.new\.[\w.]*spec\.ts$/];

/**
 * Browser E2E against the development build of `pnpm run build` (in `www`), served as it is.
 * Mobile emulation is not a native-device test: Capacitor plugins run their web fallbacks here.
 */
export default defineConfig<HarnessOptions>({
  testDir: './e2e',
  testIgnore: SPECS_OF_OTHER_FORM,
  outputDir: './test-results',
  fullyParallel: true,
  // Fixed instead of the default (half the cores): locally several worktrees share one Mac, and on
  // the 4-vCPU CI runner half the cores (2) left the slowest shard at over 6 minutes.
  workers: 3,
  forbidOnly: isCI,
  // Flaky tests must be fixed, not retried into green.
  retries: 0,
  reporter: isCI
    ? [['github'], ['html', { open: 'never' }]]
    : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: BASE_URL,
    locale: 'en-US',
    // The browser follows the job's zone; a fixed zone here ran the UTC jobs in Berlin time.
    timezoneId: TIME_ZONE,
    permissions: [],
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [
    {
      name: 'pixel-7-chromium',
      use: { ...devices['Pixel 7'] },
      testIgnore: [
        ...SPECS_OF_OTHER_FORM,
        TABLET_SPECS,
        PHONE_LANDSCAPE_SPECS,
        LAYOUT_SPECS,
      ],
    },
    // Tablet layout rules only: the journeys above do not change with the screen width.
    // The screen is set explicitly: the tablet rules depend on it, not on the viewport.
    {
      name: 'tablet-landscape-chromium',
      use: {
        ...devices['Galaxy Tab S4 landscape'],
        viewport: { width: 1024, height: 768 },
        screen: { width: 1024, height: 768 },
      },
      testMatch: TABLET_SPECS,
    },
    {
      name: 'tablet-portrait-chromium',
      use: {
        ...devices['Galaxy Tab S4'],
        viewport: { width: 768, height: 1024 },
        screen: { width: 768, height: 1024 },
      },
      testMatch: TABLET_SPECS,
    },
    // A phone turned sideways is as wide as a portrait tablet and must keep its phone layout.
    {
      name: 'pixel-7-landscape-chromium',
      use: { ...devices['Pixel 7 landscape'] },
      testMatch: PHONE_LANDSCAPE_SPECS,
    },
    // A desktop or a tablet with a mouse: the scrollbar takes width from the list.
    {
      name: 'desktop-scrollbars-chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1024, height: 768 },
        launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] },
        classicScrollbars: true,
      },
      testMatch: SCROLLBAR_SPECS,
    },
    {
      name: 'iphone-15-webkit',
      use: { ...devices['iPhone 15'] },
      testMatch: WEBKIT_SPECS,
    },
    // 200 % text as the user's text size sets it (the app does not zoom), German for the longest
    // texts, Persian for right to left, as the app offers it to choose. Named without a browser
    // suffix: CI runs them in a step of their own, outside the shards.
    {
      name: 'layout-320-de',
      use: { ...SMALLEST_PHONE, textSize: '200%', appLanguage: 'de' },
      testMatch: LAYOUT_SPECS,
    },
    {
      name: 'layout-320-rtl',
      use: { ...SMALLEST_PHONE, textSize: '200%', appLanguage: 'fa' },
      testMatch: LAYOUT_SPECS,
    },
  ],
  // Serving the build instead of `ng serve` keeps the compile out of every run; under load the
  // compile ran into the start timeout. The server refuses a missing, production or outdated build.
  webServer: {
    command:
      'node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON e2e/tools/serve-build.ts',
    url: BASE_URL,
    // A dedicated port and no reuse, so tests never run against a stale manually started server.
    reuseExistingServer: false,
    timeout: 30_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
