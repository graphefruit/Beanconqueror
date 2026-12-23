import { expect, type Page } from '@playwright/test';

import {
  BREW_FORM,
  saveBrew,
  showBrewsTab,
  tapAddBrew,
} from '../support/brew-form';
import { chooseMethod } from '../support/brew-methods';
import { toast } from '../support/toast';
import { leaveApp, returnToApp } from './device';
import {
  brewedReadings,
  brewedSeconds,
  lastAtZero,
  linksOf,
  longestSilence,
  ordersOf,
  readingsOf,
  recordingFaults,
  startAfterWeight,
  stepsOf,
  stream,
  tenths,
  timesOf,
} from './scale-evaluation';
import {
  awaitScale,
  leaveOut,
  openForm,
  pause,
  phoneTime,
  report,
  SCALE_NAME,
  test,
} from './scale-session';
import {
  cutConnection,
  journalSince,
  leaveFormAfter,
  listeners,
  pour,
} from './scale-watch';
import { lastBrew, type StoredBrew } from './stored-brew';

/**
 * The app with a real scale that is switched on beside the phone (DEVELOPING.md, "Device test with a
 * scale"). Nobody has to be there: where a brew needs a weight, made up grams stand in for those of
 * the scale (scale-watch.ts), which still says when a reading comes.
 *
 * What is known to be right is checked. How fast and how evenly a scale sends and how long it takes
 * to connect is printed as `DEVICE {…}` lines, to compare two builds or two scales.
 */

test.skip(!SCALE_NAME, 'DEVICE_SCALE names no scale');
test.describe.configure({ timeout: 3 * 60_000 });

const START = { name: 'Start timer', exact: true };
/** While the clock runs, the button "Done" shows it. */
const DONE = { name: /^Done\b/ };
/** Longer without a reading, and the app would stop a machine too late. */
const MOST_SILENCE_MS = 1_500;
/** After that long without a reading the app itself says that its scale is silent. */
const SAID_TO_BE_SILENT_MS = 5_000;
/** Some drivers leave that much time between two orders. */
const BETWEEN_ORDERS_MS = 250;
/** What answers a reading later than that may as well have waited for the next one. */
const AT_ONCE_MS = 100;

/** An espresso ends without a tap once nothing flows any more. */
const ESPRESSO = {
  bluetooth_scale_espresso_stop_on_no_weight_change: true,
  bluetooth_scale_first_drip_threshold: 0.1,
};

/** The live view, which "Start" has opened, goes back into the form once the clock stands. */
async function backInForm(page: Page, timeout?: number): Promise<void> {
  await expect(
    page.getByRole('button', { name: 'Back to the brew' }),
  ).toHaveCount(0, { timeout });
}

async function finishBrew(page: Page): Promise<void> {
  await page.getByRole('button', DONE).click();
  await backInForm(page);
}

/** Starts an espresso: its first drip comes after some four seconds, and 36 g within 15 s more. */
async function pullShot(
  page: Page,
): Promise<{ from: number; flowsUntil: number }> {
  await openForm(page);
  await chooseMethod(page, 'Portafilter');
  const from = await phoneTime(page);
  await pour(page, 0);
  await page.getByRole('button', START).click();
  await pause(4_300);
  await pour(page, 36, 15_000);
  return { from, flowsUntil: (await phoneTime(page)) + 15_000 };
}

/**
 * Checks a stored time. The clock of the app looks at its whole seconds once a second, each time a
 * little later. So a time can lack up to one second early in a brew, and up to two later on.
 */
function expectOnClock(stored: number, seconds: number, tooFew: 1 | 2): void {
  expect(seconds - stored, 'seconds too few').toBeLessThan(tooFew + 0.1);
  expect(stored - seconds, 'seconds too many').toBeLessThan(0.1);
}

/**
 * Saves the brew and checks what holds for every one: each reading that came while it ran is in it,
 * its time is the one that passed, and once it is closed nobody listens to the scale and it is told
 * nothing more.
 */
async function saveWhole(page: Page): Promise<StoredBrew> {
  await saveBrew(page);
  const closed = await phoneTime(page);
  const brew = await lastBrew(page);
  const journal = await journalSince(page, 0);
  const given = brewedReadings(journal);
  const seconds = brewedSeconds(journal);
  report('recording', {
    came: given.length,
    stored: brew.weights.length,
    seconds,
    brewTime: brew.entry.brew_time,
  });
  expect(recordingFaults(given, brew.weights)).toEqual([]);
  expectOnClock(brew.entry.brew_time, seconds, 2);
  await pause(2_000);
  expect(ordersOf(await journalSince(page, closed))).toEqual([]);
  expect(await listeners(page)).toBe(0);
  return brew;
}

// First, as each form that opens tares the scale as well.
test('the button "Tare" of a brew sets the scale to zero', async ({
  scale,
  start,
}) => {
  leaveOut(!scale.canTare, 'the scale cannot be tared');
  const page = await start({ bluetooth_scale_tare_on_brew: false });
  const before = readingsOf(await journalSince(page, 0));
  leaveOut(
    Math.abs(before.at(-1)!.grams) < 1,
    'the scale shows 0 g already: put something on it before the run',
  );
  await openForm(page, ['STOP', 'RESET']);
  const from = await phoneTime(page);
  await page.getByRole('button', { name: 'Tare scale' }).click();
  await pause(4_000);

  const journal = await journalSince(page, from);
  expect(ordersOf(journal)).toEqual(['TARE']);
  // Most drivers say 0 g themselves as they send the order, so one such reading is no answer yet.
  const atZero = lastAtZero(readingsOf(journal));
  expect(atZero.length).toBeGreaterThan(5);
  report('tare', { zeroAfterMs: atZero[0].at - from });
});

test('without a brew the scale is read, but told nothing', async ({
  start,
}) => {
  const page = await start();
  const from = await phoneTime(page);
  await pause(30_000);
  const to = await phoneTime(page);
  const journal = await journalSince(page, from);
  const readings = readingsOf(journal);
  report('readings', stream(readings, from, to));
  expect(linksOf(journal), 'the connection holds').toEqual([]);
  expect(
    longestSilence(readings, from, to),
    'milliseconds without a reading',
  ).toBeLessThan(SAID_TO_BE_SILENT_MS);
  expect(ordersOf(journal)).toEqual([]);
  expect(await listeners(page)).toBe(0);
});

test('a brew stores each reading, its amount and its pause', async ({
  start,
}) => {
  const page = await start();
  await openForm(page);
  const from = await phoneTime(page);
  await pour(page, 0);
  await page.getByRole('button', START).click();
  await pour(page, 100, 10_000);
  await pause(12_000);
  await finishBrew(page);
  await pause(4_000);
  await page.getByRole('button', { name: 'Resume timer' }).click();
  await pour(page, 150, 6_000);
  await pause(8_000);
  await finishBrew(page);
  const { entry, pauses } = await saveWhole(page);

  expect(entry.brew_quantity).toBe(150);
  const journal = await journalSince(page, from);
  // The last one is told as the form closes.
  expect(ordersOf(journal)).toEqual(['START', 'STOP', 'START', 'STOP', 'STOP']);
  const [, resumed] = timesOf(journal, 'START');
  const [paused] = timesOf(journal, 'STOP');
  expect(pauses).toHaveLength(1);
  expect(pauses[0]).toBeCloseTo((resumed - paused) / 1000, 1);
});

test('an espresso ends by its weight, with its first drip and amount', async ({
  start,
}) => {
  const page = await start(ESPRESSO);
  const { from, flowsUntil } = await pullShot(page);
  await backInForm(page, 25_000);
  const { entry } = await saveWhole(page);

  const journal = await journalSince(page, from);
  const [started] = timesOf(journal, 'START');
  const [ended] = timesOf(journal, 'STOP');
  const drip = brewedReadings(journal).find(
    ({ grams }) =>
      tenths(grams) >= ESPRESSO.bluetooth_scale_first_drip_threshold,
  )!;
  const dripAfter = (drip.at - started) / 1000;
  report('espresso', { dripAfter, endedAfterFlowMs: ended - flowsUntil });
  expectOnClock(entry.coffee_first_drip_time, dripAfter, 1);
  expect(entry.brew_beverage_quantity).toBe(36);
  expect(ended).toBeGreaterThan(flowsUntil);
});

test('a brew that waits for the first weight starts with it, not before', async ({
  start,
}) => {
  const least = 2;
  const page = await start({
    bluetooth_scale_listening_threshold_active: true,
    bluetooth_scale_listening_threshold_start: least,
  });
  await openForm(page);
  // The app takes for coffee what lies on the scale, and a wrong weight as some send it now and then.
  await pour(page, 0);
  const from = await phoneTime(page);
  await page.getByRole('button', { name: 'Start listening to scale' }).click();
  await expect(toast(page, 'Now listening to the scale')).toBeVisible();
  await pause(10_000);
  const atRest = await journalSince(page, from);
  expect(readingsOf(atRest).length, 'readings of 0 g').toBeGreaterThan(5);
  expect(ordersOf(atRest), 'orders at 0 g').not.toContain('START');

  await pour(page, 5);
  await expect(page.getByRole('button', DONE)).toBeVisible();
  await pause(2_000);
  await finishBrew(page);
  await saveWhole(page);

  const journal = await journalSince(page, from);
  const startedAfterMs = startAfterWeight(journal, least);
  report('first weight', { startedAfterMs });
  expect(
    startedAfterMs,
    'milliseconds from the first weight to the start',
  ).toBeLessThan(AT_ONCE_MS);
});

// With the 50 ms of a new installation the scale has all its orders before the form has closed. With
// these some are still due then. 1,000 ms is the most that the settings offer.
for (const commandDelay of [500, 1_000]) {
  test(`a form that is left tells the scale nothing more once it is gone, ${commandDelay} ms between two orders`, async ({
    start,
  }) => {
    const page = await start({ bluetooth_command_delay: commandDelay });
    await showBrewsTab(page);
    for (const orders of [0, 1, 2, 3]) {
      const leaving = leaveFormAfter(page, orders, BREW_FORM);
      await tapAddBrew(page);
      const { left, gone } = await leaving;
      await pause(3 * commandDelay + 1_000);
      const journal = await journalSince(page, left);
      const after = journal.filter(({ at }) => at >= gone);
      // While it closes its brew is still open, so what the scale is told then is only printed.
      report('left', {
        orders,
        goneAfterMs: gone - left,
        whileItCloses: ordersOf(journal.filter(({ at }) => at < gone)),
      });
      expect(ordersOf(after), `left after ${orders} orders`).toEqual([]);
      expect(await listeners(page)).toBe(0);
    }
  });
}

test('a brew is weighed on while the app is in the background', async ({
  start,
}) => {
  const page = await start();
  await openForm(page);
  await page.getByRole('button', START).click();
  await pause(5_000);
  const away = await phoneTime(page);
  await leaveApp();
  await pause(15_000);
  await returnToApp();
  const back = await phoneTime(page);
  await pause(3_000);
  await finishBrew(page);
  await saveWhole(page);

  const journal = await journalSince(page, away);
  const readings = readingsOf(journal);
  report('in the background', stream(readings, away, back));
  expect(linksOf(journal)).not.toContain('disconnect');
  expect(longestSilence(readings, away, back)).toBeLessThan(MOST_SILENCE_MS);
});

test('the scale is let go in the background once the brew has ended there', async ({
  start,
}) => {
  const page = await start(ESPRESSO);
  const { from } = await pullShot(page);
  await leaveApp();
  await pause(20_000);
  await returnToApp();
  const took = await awaitScale(page, await phoneTime(page));
  const { entry } = await saveWhole(page);

  const journal = await journalSince(page, from);
  const [ended] = timesOf(journal, 'STOP');
  const [letGo] = timesOf(journal, 'disconnect');
  report('back from the background', { letGoAfterMs: letGo - ended, ...took });
  expect(letGo - ended, 'time to stop its timer').toBeGreaterThan(
    BETWEEN_ORDERS_MS,
  );
  expect(stepsOf(journal)).toEqual([
    'START',
    'STOP',
    'disconnect',
    'connect',
    'connected',
    // The last one is told as the form closes.
    'STOP',
  ]);
  expect(entry.brew_beverage_quantity).toBe(36);
});

// Last, as a scale whose connection was cut can stay silent until it is switched off and on.
for (const [how, toldAfterMs] of [
  ['at once', 0],
  ['only after five seconds', 5_000],
] as const) {
  test(`a brew goes on when the scale is lost and the app hears of it ${how}`, async ({
    start,
  }) => {
    const page = await start();
    await openForm(page);
    await pour(page, 0);
    const from = await phoneTime(page);
    await page.getByRole('button', START).click();
    await pour(page, 60, 4_000);
    await pause(6_000);
    const cut = await phoneTime(page);
    await cutConnection(page, toldAfterMs);
    await pause(toldAfterMs + 3_000);
    const weight = page.getByRole('paragraph').filter({ hasText: /^Weight/ });
    await expect(weight).toHaveText(/60\.0 g/, { timeout: 1_000 });
    const away = linksOf(await journalSince(page, cut));
    expect(away, 'the scale is still gone').not.toContain('connected');
    report('lost', { toldAfterMs, ...(await awaitScale(page, cut)) });
    await pause(2_000);
    await pour(page, 90, 3_000);
    await pause(5_000);
    await finishBrew(page);
    const { entry, smoothed } = await saveWhole(page);

    const journal = await journalSince(page, from);
    // Neither tared nor started anew.
    expect(ordersOf(journal)).toEqual(['START', 'STOP', 'STOP']);
    expect(entry.brew_quantity).toBe(90);
    // Smoothed from 0 g on, the 60 g of before would seem to flow out and in again.
    const [back] = timesOf(journal, 'connected');
    const afterwards = smoothed.filter(({ at }) => at > back);
    expect(
      Math.min(...afterwards.map(({ grams }) => grams)),
    ).toBeGreaterThanOrEqual(60);
  });
}
