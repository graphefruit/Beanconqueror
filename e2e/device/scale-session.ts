import { test as base, expect, type Page } from '@playwright/test';

import { openAddBrew, showBrewsTab } from '../support/brew-form';
import { addEspresso } from '../support/brew-methods';
import { firstBrewData } from '../support/first-brew';
import { NEW_INSTALL_SETTINGS } from '../support/first-brew-data';
import {
  devicePage,
  openDevicePage,
  storedSetting,
  storedSettings,
  type StoredSettings,
} from '../support/settings';
import {
  APKS,
  APP_ID,
  BUILDS,
  clearAppData,
  closeApp,
  coldStart,
  installApp,
  report as reportLine,
  seedRunningApp,
  shell,
  type RunningApp,
} from './device';
import {
  connecting,
  ordersOf,
  whyNoWeight,
  type Connecting,
  type Order,
} from './scale-evaluation';
import { canTare, journalSince, listeners, watchScale } from './scale-watch';

/**
 * The app on the phone with a scale beside it. The scale is searched and connected once, as a user
 * does it. After that each test starts the app anew, with fresh data and the settings it needs, so
 * none depends on what another one left behind.
 */

/** A part of the name that the scale shows in the search, so that no other one is connected. */
export const SCALE_NAME = process.env.DEVICE_SCALE;
/** What a search for Bluetooth devices needs; which of them exist depends on the Android version. */
const PERMISSIONS = [
  'ACCESS_COARSE_LOCATION',
  'ACCESS_FINE_LOCATION',
  'BLUETOOTH_SCAN',
  'BLUETOOTH_CONNECT',
];

interface PairedScale {
  /** The settings of the app, with this scale in them. */
  readonly settings: StoredSettings;
  readonly canTare: boolean;
}

/** One kind of scale the app knows says nothing while its weight stays the same (`ScaleType`). */
const sendsChangesOnly = (settings: StoredSettings) =>
  settings['scale_type'] === 'FUTULA';

/** `start` starts the app and gives its page once the scale weighs; the app is closed afterwards. */
export const test = base.extend<
  { start: (settings?: StoredSettings) => Promise<Page> },
  { scale: PairedScale }
>({
  scale: [
    async ({}, use) => use(await pairScale()),
    { scope: 'worker', timeout: 3 * 60_000 },
  ],
  start: async ({ scale }, use) => {
    leaveOut(
      sendsChangesOnly(scale.settings),
      'this kind of scale only sends a weight that changes',
    );
    let app: RunningApp | undefined;
    await use(async (settings = {}) => {
      app = await startApp({ ...scale.settings, ...settings });
      report('start', { ...(await awaitScale(app.page, app.launchedAt)) });
      return app.page;
    });
    if (app) {
      await closeApp(app);
    }
  },
});

/** The test plays in real time, as the scale and a brew do. */
export const pause = (ms: number) =>
  new Promise((resolve) => setTimeout(resolve, ms));

/** The clock of the phone, which the app dates its readings with. */
export function phoneTime(page: Page): Promise<number> {
  return page.evaluate(() => Date.now());
}

/** Prints numbers that are neither right nor wrong, to compare two builds or two scales. */
export function report(name: string, values: Record<string, unknown>): void {
  const run = base.info().repeatEachIndex + 1;
  reportLine({ build: BUILDS[0], brews: 1, run }, name, values);
}

/** Leaves out what this scale cannot show, and says why, which the list of the results does not. */
export function leaveOut(when: boolean, why: string): void {
  if (when) {
    report('left out', { test: base.info().title, why });
  }
  base.skip(when, why);
}

/** Waits until the app has its scale since `from` and got a weight; gives how long that took. */
export async function awaitScale(
  page: Page,
  from: number,
): Promise<Connecting> {
  let took: Connecting = {};
  await expect
    .poll(
      async () => {
        const journal = await journalSince(page, from);
        took = connecting(journal, from);
        return took.firstReadingAfterMs ?? whyNoWeight(journal);
      },
      { message: 'the app has its scale and a weight', timeout: 60_000 },
    )
    .toEqual(expect.any(Number));
  return took;
}

/** Opens the form of a new brew and waits until the scale got the `orders` that this gives. */
export async function openForm(
  page: Page,
  orders: readonly Order[] = ['TARE', 'STOP', 'RESET'],
): Promise<void> {
  await showBrewsTab(page);
  const from = await phoneTime(page);
  await openAddBrew(page);
  await expect
    .poll(async () => ordersOf(await journalSince(page, from)))
    .toEqual(orders);
  // So a count of none afterwards means something.
  expect(await listeners(page), 'the form listens').toBeGreaterThan(0);
}

/** Installs the app and connects the scale in its settings. */
async function pairScale(): Promise<PairedScale> {
  expect(BUILDS, 'DEVICE_BUILDS names the one build to play').toHaveLength(1);
  await installApp(APKS[BUILDS[0]]);
  const app = await startApp({});
  const { page } = app;
  await openDevicePage(page, 'Scale');
  const connect = { name: 'Connect', exact: true };
  const search = await phoneTime(page);
  await devicePage(page).getByRole('button', connect).click();
  await page
    .getByRole('radio', { name: SCALE_NAME })
    .click({ timeout: 45_000 });
  const from = await phoneTime(page);
  await page.getByRole('button', connect).click();
  await expect
    .poll(storedSetting(page, 'scale_id'), {
      message: 'the app has connected the scale and stored it',
      timeout: 60_000,
    })
    .not.toBe('');
  const settings = await storedSettings(page);
  const took = sendsChangesOnly(settings) ? {} : await awaitScale(page, from);
  const foundAfterMs = from - search;
  report('pairing', { scale: settings['scale_type'], foundAfterMs, ...took });
  const paired = { settings, canTare: await canTare(page) };
  await closeApp(app);
  return paired;
}

/**
 * The app with one bean, a V60, an espresso method, a grinder and a brew, watched from its start
 * on. Everything of before is deleted: over a backup with more brews in it the app asks at its start
 * whether it shall take that instead.
 */
async function startApp(settings: StoredSettings): Promise<RunningApp> {
  await clearAppData();
  for (const permission of PERMISSIONS) {
    await shell(`pm grant ${APP_ID} android.permission.${permission}`).catch(
      () => undefined,
    );
  }
  const data = firstBrewData(new Date(), (first) => {
    addEspresso(first);
    // The automatic backup says so when it cannot write, which would lie over the form.
    const quiet = { show_backup_issues: false };
    Object.assign(first.SETTINGS[0], NEW_INSTALL_SETTINGS[0], quiet, settings);
  });
  const before = await coldStart();
  await seedRunningApp(before.page, data);
  await closeApp(before);
  const app = await coldStart();
  await watchScale(app.page);
  return app;
}
