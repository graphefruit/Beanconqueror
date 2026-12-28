import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import {
  addPreparationMethod,
  BREW_TEST_START,
  brewAction,
  brewField,
  chooseInBrewSelect,
  openAddBrew,
  saveBrew,
  showBrewsTab,
} from './support/brew-form';
import { detailGroup, detailValue } from './support/details';
import { startWithFirstBrew, type FirstBrewData } from './support/first-brew';
import { timeInput } from './support/overlays';
import { openFromProfile } from './support/profile';
import { choose } from './support/settings';
import { readStoredValue } from './support/stored-values';

/**
 * Characterization of the brew timer without a real Bluetooth device: start,
 * bloom and first-drip marks, pause, resume, reset, and the time landing in
 * the saved brew.
 *
 * Time is moved with `page.clock.fastForward`. The clock keeps running in
 * between, because pausing it (`pauseAt`) hangs the brew form, so a shown
 * time may be up to two seconds later than the jumps add up to. Wherever the
 * app derives one time from another (pause, saved brew, coffee brew time) the
 * tests compare exactly.
 *
 * Boundary: the web build pretends that a scale, pressure and temperature
 * sensor are connected and feeds random readings while the timer runs (see
 * brew-brewing-graph `!platform.is('capacitor')`). Those readings also land
 * in the weight fields, so these tests never assert them. Real devices are
 * not covered here.
 */

/** Starts on the Brews tab with one bean, a V60, one grinder and one brew. */
async function start(
  page: Page,
  change?: (data: FirstBrewData) => void,
): Promise<void> {
  await page.clock.install({ time: BREW_TEST_START });
  await startWithFirstBrew(page, BREW_TEST_START, change);
}

async function tick(page: Page, seconds: number): Promise<void> {
  await page.clock.fastForward(seconds * 1000);
}

/** m:ss of at least `seconds` and at most two seconds of drift more. */
function about(seconds: number): RegExp {
  const allowed = [seconds, seconds + 1, seconds + 2].map(
    (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`,
  );
  return new RegExp(`^(${allowed.join('|')})$`);
}

async function expectAbout(field: Locator, seconds: number): Promise<string> {
  await expect(field).toHaveValue(about(seconds));
  return field.inputValue();
}

/** The same for the live view's measure row, which shows the time as text. */
async function expectAboutText(
  tile: Locator,
  seconds: number,
): Promise<string> {
  await expect(tile).toHaveText(about(seconds));
  return (await tile.textContent()) ?? '';
}

function seconds(mss: string): number {
  const [m, s] = mss.split(':').map(Number);
  return m * 60 + s;
}

const timeField = (page: Page) => brewField(page, 'Brew time');

interface StoredBrew {
  brew_time: number;
  brew_time_milliseconds: number;
  flow_profile: string;
}

/** The brews in the database, newest last. */
async function storedBrews(page: Page): Promise<StoredBrew[]> {
  return (await readStoredValue<StoredBrew[]>(page, 'BREWS')) ?? [];
}

/** The live view and the numbers of its measure row, without their units. */
function maximizedGraph(page: Page) {
  const view = page.locator('brew-flow');
  return {
    view,
    time: view.locator('.measure .time .num'),
    weight: view.locator('.measure [data-value="weight"]'),
    temperature: view.locator('.measure [data-value="temperature"]'),
  };
}

/**
 * Opens the live view and waits until it lies over the form: only then are the
 * buttons of the form hidden, so that a button both have is found once.
 */
async function openLiveView(page: Page) {
  await page.getByRole('button', { name: 'Maximize flow graph' }).click();
  await expect(
    page.getByRole('button', { name: 'Back to the brew' }),
  ).toBeVisible();
  return maximizedGraph(page);
}

/** "Done · 0:24", the main button of the bar "Brewing" while the timer runs. */
const DONE = /^Done\b/;

/**
 * Starts the timer and waits until it runs before time is moved: the bar
 * shows "Done", in the form as in the live view.
 */
async function startTimer(
  page: Page,
  running: string | RegExp = DONE,
): Promise<void> {
  await page.getByRole('button', { name: 'Start timer' }).click();
  await expect(page.getByRole('button', { name: running })).toBeVisible();
}

/**
 * A device ends the brew, as a machine does that reports the end of its shot.
 * The browser has no such device, so the brew is stopped as its session would
 * stop it, through Angular's development hooks.
 */
async function endByDevice(page: Page): Promise<void> {
  await page.evaluate(() => {
    const { ng } = window as unknown as {
      ng: { getComponent(element: Element): unknown };
    };
    const timer = ng.getComponent(document.querySelector('brew-timer')!) as {
      session(): { stop(cause: string): void };
    };
    timer.session().stop('machineEnded');
  });
}

/**
 * The keyboard of a phone opens: the page gets that much less height, and
 * Capacitor tells it. The browser has none, so both are done here.
 */
async function openKeyboard(page: Page, height = 335): Promise<void> {
  const tell = (event: string) =>
    page.evaluate((name) => window.dispatchEvent(new Event(name)), event);
  const screen = page.viewportSize()!;
  await tell('keyboardWillShow');
  await page.setViewportSize({ ...screen, height: screen.height - height });
  await tell('keyboardDidShow');
}

// Untitled, so that the tests keep their names.
test.describe(() => {
  test.beforeEach(async ({ page }) => start(page));

  test('the timer runs, marks the bloom time, pauses, resumes and is saved with the brew', async ({
    page,
  }) => {
    // The graph takes readings from the start, so the timer starts right away.
    await openAddBrew(page);
    // Empty when the form opens, filled with 0:00 shortly after.
    await expect(timeField(page)).toHaveValue(/^(0:00)?$/);

    await startTimer(page);
    await tick(page, 5);
    await expectAbout(timeField(page), 5);
    // A filter method offers a bloom mark, but no first-drip mark.
    await expect(
      page.getByRole('button', { name: 'Set first drip time' }),
    ).toHaveCount(0);
    await page.getByRole('button', { name: 'Set bloom time' }).click();
    const bloom = await expectAbout(
      brewField(page, 'Bloom Time / Pre-infusion'),
      5,
    );

    await tick(page, 20);
    await page.getByRole('button', { name: DONE }).click();
    await expect(
      page.getByRole('button', { name: 'Resume timer' }),
    ).toBeVisible();
    const paused = await expectAbout(timeField(page), 25);
    await expect(page.getByRole('button', { name: 'Start timer' })).toHaveCount(
      0,
    );

    // Time does not move while paused.
    await tick(page, 10);
    await expect(timeField(page)).toHaveValue(paused);

    await page.getByRole('button', { name: 'Resume timer' }).click();
    await tick(page, 5);
    await page.getByRole('button', { name: DONE }).click();
    await expect(
      page.getByRole('button', { name: 'Resume timer' }),
    ).toBeVisible();
    const total = await expectAbout(timeField(page), seconds(paused) + 5);
    // The bloom mark keeps its value.
    await expect(brewField(page, 'Bloom Time / Pre-infusion')).toHaveValue(
      bloom,
    );

    await saveBrew(page);
    await brewAction(page, 'Details');
    // Details show the times as the card does, minutes without a leading
    // zero, in the recipe.
    const recipe = detailGroup(page, 'Recipe');
    await expect(recipe).toContainText(total);
    await expect(detailValue(page, 'Bloom', recipe)).toHaveText(bloom);
  });

  test('an espresso method takes the first drip from the scale and changes it at its mark', async ({
    page,
  }) => {
    await addPreparationMethod(page, 'Espresso Machine');
    await openAddBrew(page);
    await chooseInBrewSelect(page, 'Preparation', 'Espresso Machine');
    await expect(
      page.getByRole('button', {
        name: 'Preparation, Espresso Machine',
      }),
    ).toBeVisible();

    await startTimer(page);
    await tick(page, 8);
    // The scale finds the first drip itself, so the timer offers no button
    // that could overwrite it.
    await expect(
      page.getByRole('button', { name: 'Set first drip time' }),
    ).toHaveCount(0);
    const dripField = brewField(page, 'First drip time');
    await expect(dripField).toHaveValue(/^0:(0[1-9]|[1-5]\d)$/);
    const drip = await dripField.inputValue();

    await tick(page, 22);
    await page.getByRole('button', { name: DONE }).click();
    await expect(
      page.getByRole('button', { name: 'Resume timer' }),
    ).toBeVisible();
    const total = await expectAbout(timeField(page), 30);

    // Coffee brew time = total time minus time to first drip, with hours.
    const brewTime = seconds(total) - seconds(drip);
    await expect(page.getByText(/Coffee Brew Time:/)).toHaveText(
      new RegExp(
        `Coffee Brew Time:\\s*0:${String(brewTime).padStart(2, '0')}$`,
      ),
    );

    // Its mark in the graph is a button that opens the time input.
    await page
      .getByRole('button', {
        name: `First drip time ${drip}, change`,
      })
      .focus();
    await page.keyboard.press('Enter');
    const picker = page.getByRole('checkbox', { name: 'Show hours' });
    await expect(picker).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(picker).toHaveCount(0);
    await expect(dripField).toHaveValue(drip);

    // A time chosen there lands in the field, on the mark and in the brew.
    // The button lies on the mark's label, so a tap on the label reaches it.
    const chosen = seconds(drip) === 4 ? 5 : 4;
    await page
      .getByRole('button', { name: /^First drip time \d+:\d\d, change$/ })
      .click();
    await timeInput(page, 'Minutes').fill('0');
    await timeInput(page, 'Seconds').fill(String(chosen));
    await page.getByRole('button', { name: 'Choose', exact: true }).click();
    await expect(dripField).toHaveValue(`0:0${chosen}`);
    await expect(
      page.getByRole('button', {
        name: `First drip time 0:0${chosen}, change`,
      }),
    ).toHaveCount(1);

    await saveBrew(page);
    await brewAction(page, 'Details');
    await expect(
      detailValue(page, 'First drip', detailGroup(page, 'Recipe')),
    ).toHaveText(`0:0${chosen}`);
  });

  // Tapping the pressure tile zeroes the sensor; keyboard and screen reader
  // users reach the same action. The fixture fails the test on any page error.
  test('the pressure tile of an espresso method is a button that zeroes the sensor', async ({
    page,
  }) => {
    await addPreparationMethod(page, 'Espresso Machine');
    await openAddBrew(page);
    await chooseInBrewSelect(page, 'Preparation', 'Espresso Machine');
    const pressure = page.getByRole('button', {
      name: /^Pressure .*Set pressure to zero/,
    });
    await expect(pressure).toBeVisible();
    await expect(pressure).toHaveAttribute('tabindex', '0');

    await pressure.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press(' ');
    await expect(pressure).toBeFocused();
  });

  // The fixture fails the test on any page or console error, e.g. from the
  // pressure line of a timer started before the graph is drawn.
  test('switching to an espresso method in the open form and starting at once records without errors', async ({
    page,
  }) => {
    await addPreparationMethod(page, 'Espresso Machine');
    await openAddBrew(page);
    await chooseInBrewSelect(page, 'Preparation', 'V60');
    await chooseInBrewSelect(page, 'Preparation', 'Espresso Machine');

    await startTimer(page);
    await tick(page, 3);
    await page.getByRole('button', { name: DONE }).click();
    await expectAbout(timeField(page), 3);
  });

  test('editing a brew keeps its time and asks for a reset before the timer starts again', async ({
    page,
  }) => {
    await openAddBrew(page);
    await startTimer(page);
    await tick(page, 25);
    await page.getByRole('button', { name: DONE }).click();
    const saved = await expectAbout(timeField(page), 25);
    await saveBrew(page);
    await expect
      .poll(async () => (await storedBrews(page)).map((brew) => brew.brew_time))
      .toContain(seconds(saved));

    await brewAction(page, 'Edit');
    await expect(timeField(page)).toHaveValue(saved);
    // With a device connected (the browser build pretends one is), a stored
    // time is not continued: the timer has to start from zero.
    await page.getByRole('button', { name: 'Start timer' }).click();
    const question = page.getByRole('alertdialog', { name: 'Reset timer!' });
    await expect(question).toBeVisible();
    await question.getByRole('button', { name: 'Ok' }).click();
    await expect(question).toHaveCount(0);
    await expect(timeField(page)).toHaveValue(saved);

    await page.getByRole('button', { name: 'Reset timer' }).click();
    await expect(timeField(page)).toHaveValue('0:00');
    await startTimer(page);
    await tick(page, 5);
    await page.getByRole('button', { name: DONE }).click();
    await expect(
      page.getByRole('button', { name: 'Resume timer' }),
    ).toBeVisible();
    const total = await expectAbout(timeField(page), 5);
    await saveBrew(page);

    await expect
      .poll(async () => (await storedBrews(page)).map((brew) => brew.brew_time))
      .toContain(seconds(total));
    expect(
      (await storedBrews(page)).map((brew) => brew.brew_time),
    ).not.toContain(seconds(saved));
  });

  test('in millisecond mode the timer shows, saves and edits milliseconds', async ({
    page,
  }) => {
    await openFromProfile(page, 'Brewing');
    await choose(page, 'Time display', '0.001 s');
    await showBrewsTab(page);

    await openAddBrew(page);
    await startTimer(page);
    await tick(page, 5);
    // Three decimal places unless the settings ask for fewer.
    await expect(timeField(page)).toHaveValue(/^0:0[5-7]\.\d{3}$/);
    await page.getByRole('button', { name: DONE }).click();
    await expect(
      page.getByRole('button', { name: 'Resume timer' }),
    ).toBeVisible();
    // The exact time of the pause is written in the next frame.
    await tick(page, 1);
    const shown = await timeField(page).inputValue();
    await tick(page, 2);
    await expect(timeField(page)).toHaveValue(shown);
    await saveBrew(page);

    const [, secondsShown, millisShown] = /^0:(\d\d)\.(\d{3})$/.exec(shown)!;
    await expect
      .poll(async () =>
        (await storedBrews(page)).map((brew) => [
          brew.brew_time,
          brew.brew_time_milliseconds,
        ]),
      )
      .toContainEqual([Number(secondsShown), Number(millisShown)]);

    await brewAction(page, 'Edit');
    await expect(timeField(page)).toHaveValue(shown);
  });

  test('"Done" stays above the open keyboard while the brew runs, and the field above it', async ({
    page,
  }) => {
    await openAddBrew(page);
    await startTimer(page);
    const notes = brewField(page, 'Notes');
    // Into the lower part of the screen, where the keyboard will open.
    await notes.evaluate((element) => element.scrollIntoView({ block: 'end' }));
    await notes.click();

    await openKeyboard(page);

    const done = page.getByRole('button', { name: DONE });
    await expect(done).toBeInViewport({ ratio: 1 });
    await expect
      .poll(async () => {
        const [field, button] = [
          await notes.boundingBox(),
          await done.boundingBox(),
        ];
        return field!.y + field!.height <= button!.y;
      })
      .toBe(true);
    await expect(notes).toBeFocused();
    await done.click();
    await expect(
      page.getByRole('button', { name: 'Resume timer' }),
    ).toBeVisible();
  });

  test('the live view starts the brew, shows its values and goes back to the form after "Done"', async ({
    page,
  }) => {
    await openAddBrew(page);
    const graph = await openLiveView(page);
    await expect(graph.weight).toHaveText('–');

    await startTimer(page);
    await tick(page, 5);
    await expectAboutText(graph.time, 5);
    // The browser build has no scale weight, but its simulated sensors send a
    // new temperature every 100 ms while the brew runs.
    await expect(graph.weight).toHaveText('0.0');
    await expect(graph.temperature).toHaveText(/^\d+(\.\d)?$/);
    const running = await graph.temperature.textContent();
    await expect(graph.temperature).not.toHaveText(running!);

    const pausedTime = await expectAboutText(graph.time, 5);
    await page.getByRole('button', { name: DONE }).click();
    await expect(graph.view).toHaveCount(0);
    // The form shows the time the brew stopped at.
    await expect(timeField(page)).toHaveValue(about(seconds(pausedTime)));
  });

  test('the live view goes back to the form also when a device ends the brew, and comes back when it goes on', async ({
    page,
  }) => {
    await openAddBrew(page);
    const { view, time } = await openLiveView(page);
    await startTimer(page);
    await tick(page, 24);
    await expectAboutText(time, 24);

    await endByDevice(page);

    await expect(view).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Resume timer' }),
    ).toBeVisible();
    const stoppedAt = await expectAbout(timeField(page), 24);
    // Nobody tapped, so a screen reader says why the view is gone.
    await expect(
      page.getByText(`Recording stopped, ${stoppedAt}`),
    ).toBeAttached();

    await page.getByRole('button', { name: 'Resume timer' }).click();
    await expect(
      page.getByRole('button', { name: 'Back to the brew' }),
    ).toBeVisible();
    // The clock ran on while the view came in, so only the least time is known.
    await tick(page, 5);
    await expect
      .poll(async () => seconds((await time.textContent()) ?? ''))
      .toBeGreaterThanOrEqual(seconds(stoppedAt) + 5);
  });
});

test.describe('without the brew time parameter', () => {
  test.beforeEach(async ({ page }) =>
    start(page, (data) => {
      data.SETTINGS[0].manage_parameters.brew_time = false;
    }),
  );

  test('the timer stays with the graph, also in the maximized graph', async ({
    page,
  }) => {
    // The web build reports the scale as connected, which shows its tiles and
    // offers the maximized graph. Graph and timer hang on no field.
    await openAddBrew(page);
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await expect(brewField(page, 'Brew time')).toBeVisible();
    const startButton = page.getByRole('button', { name: 'Start timer' });
    await expect(startButton).toBeVisible();
    const maximize = page.getByRole('button', { name: 'Maximize flow graph' });
    await expect(maximize).toBeVisible();

    await maximize.click();
    const close = page.getByRole('button', { name: 'Back to the brew' });
    await expect(close).toBeVisible();
    // The page behind the maximized graph is hidden, so this is its button.
    await expect(startButton).toBeVisible();
    await close.click();
    await expect(maximize).toBeVisible();
  });

  // Whether a brew without the field records against time 0 or throws was an
  // open question: nothing records until the timer starts.
  test('nothing is recorded and the brew is saved without time and flow', async ({
    page,
  }) => {
    await openAddBrew(page);
    await page.getByRole('button', { name: 'Maximize flow graph' }).click();
    const graph = maximizedGraph(page);
    await expect(graph.weight).toHaveText('–');
    await expect(graph.temperature).toHaveText('–');
    await expect(
      page.getByRole('button', { name: 'Start listening to scale' }),
    ).toHaveCount(0);
    await tick(page, 10);
    await expect(graph.weight).toHaveText('–');
    await expect(graph.temperature).toHaveText('–');
    await page.getByRole('button', { name: 'Back to the brew' }).click();
    await expect(graph.view).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Download flow profile' }),
    ).toHaveCount(0);

    await saveBrew(page);
    await expect.poll(async () => (await storedBrews(page)).length).toBe(2);
    const [, saved] = await storedBrews(page);
    expect(saved).toMatchObject({ brew_time: 0, flow_profile: '' });
  });
});
