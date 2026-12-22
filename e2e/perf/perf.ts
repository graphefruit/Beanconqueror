import { cpus } from 'node:os';

import type { FileChooser, Page, TestInfo } from '@playwright/test';

export { seedDatabase } from '../support/seed';

/**
 * Measuring helpers for the performance specs. Times come from the page's own clock
 * (`performance.now()`): they start at an event in the page (navigation start, the last input, a
 * file input's `change` event) and end when the page itself sees the result, checked every frame.
 * So Playwright's round trips and polling do not count. They are wall-clock times under the CPU
 * throttling below.
 */

/** CPU slowdown as an approximation of an older Android phone. `PERF_CPU_THROTTLING=1` turns it off. */
export const CPU_THROTTLING = Number(process.env.PERF_CPU_THROTTLING ?? 4);

/** Main thread has to be free of long tasks this long before an interaction counts as settled. */
const QUIET_WINDOW_MS = 1_000;
/** Longest wait for content or a quiet main thread. */
const WAIT_TIMEOUT_MS = 120_000;

/**
 * Share of the machine's CPU time (all cores) above which a test warns that it ran on a busy
 * machine. Other processes slow the throttled page down further: with parallel test runs values
 * were up to 2.3 times the median on a quiet machine (the longest frame almost five times), so
 * they say nothing about the budgets.
 */
export const BUSY_LIMIT = 0.3;

export interface PerfWindow {
  __perf: {
    longTasks: { start: number; end: number }[];
    /** Time of the last pointer down or text input. */
    lastInput: number;
    /** Times of clicks on download links, i.e. when the app hands a file to the browser. */
    downloads: number[];
    /** Per canvas, the times of the first and the last call that painted on it. */
    canvasDraws: WeakMap<HTMLCanvasElement, { first: number; last: number }>;
    /**
     * Timers as they were before zone.js patched them. Waiting with the patched ones would run
     * Angular change detection on every tick and so change what is measured.
     */
    nextFrame: () => Promise<unknown>;
    sleep: (ms: number) => Promise<unknown>;
    /** Start times of the frames since `recordFrames`, until `recordedFrames` stops it. */
    frames: number[] | undefined;
    recordFrames: () => void;
    /** Since `watchSpinner`: when the first spinner shown after it was gone again. */
    spinnerGone?: Promise<number>;
  };
}

/**
 * Records long tasks, the last user input, started downloads and painting on canvases; runs
 * before the app on every navigation.
 */
export async function installPerfObserver(page: Page): Promise<void> {
  await page.addInitScript(observePerf);
}

/**
 * The recording of `installPerfObserver`, runs in the page. On a device the app is already running
 * when the test connects, so the device tests run it with `page.evaluate` instead.
 */
export function observePerf(): void {
  const requestFrame = window.requestAnimationFrame.bind(window);
  const setTimer = window.setTimeout.bind(window);
  const perf: PerfWindow['__perf'] = {
    longTasks: [],
    lastInput: 0,
    downloads: [],
    canvasDraws: new WeakMap(),
    nextFrame: () => new Promise((resolve) => requestFrame(resolve)),
    sleep: (ms) => new Promise((resolve) => setTimer(resolve, ms)),
    frames: undefined,
    recordFrames: () => {
      const frames: number[] = [];
      perf.frames = frames;
      const record = () => {
        if (perf.frames === frames) {
          // Not the time given to the callback: a frame that was held up gets the one it was due at.
          frames.push(performance.now());
          requestFrame(record);
        }
      };
      requestFrame(record);
    },
  };
  (window as unknown as PerfWindow).__perf = perf;
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      perf.longTasks.push({
        start: entry.startTime,
        end: entry.startTime + entry.duration,
      });
    }
  }).observe({ type: 'longtask', buffered: true });
  // Chart.js paints its charts with these calls, frame by frame while a chart animates.
  const context = CanvasRenderingContext2D.prototype as unknown as Record<
    string,
    (this: CanvasRenderingContext2D, ...args: unknown[]) => unknown
  >;
  for (const name of [
    'fill',
    'stroke',
    'fillRect',
    'strokeRect',
    'fillText',
    'strokeText',
    'drawImage',
  ]) {
    const paint = context[name];
    context[name] = function (...args) {
      const now = performance.now();
      const draws = perf.canvasDraws.get(this.canvas);
      if (draws) {
        draws.last = now;
      } else {
        perf.canvasDraws.set(this.canvas, { first: now, last: now });
      }
      return paint.apply(this, args);
    };
  }
  const mark = () => {
    perf.lastInput = performance.now();
  };
  document.addEventListener('pointerdown', mark, true);
  document.addEventListener('input', mark, true);
  // The web build downloads a file by clicking a temporary <a download> in the document.
  document.addEventListener(
    'click',
    (event) => {
      if (
        event.target instanceof HTMLAnchorElement &&
        event.target.hasAttribute('download')
      ) {
        perf.downloads.push(performance.now());
      }
    },
    true,
  );
}

export async function throttleCpu(page: Page): Promise<void> {
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setCPUThrottlingRate', {
    rate: CPU_THROTTLING,
  });
}

export interface Timing {
  /** From the input (or navigation start) until the expected content is shown. */
  visible: number;
  /**
   * Until the main thread is also free of long tasks (`QUIET_WINDOW_MS`), like time to
   * interactive. With `Expected.drawn` also until nothing paints on the canvases any more.
   */
  settled: number;
  /** Long tasks in that period: their sum and the longest one. */
  longTasksTotal: number;
  longestTask: number;
  /**
   * Only with `Expected.drawn`: until every canvas got its first painting call, and until the
   * last painting call on any of them.
   */
  firstDraw?: number;
  lastDraw?: number;
}

/** Content that has to be on screen: an element matching `selector`, optionally with `text`. */
export interface Expected {
  selector: string;
  text?: string;
  /**
   * For canvases: every element matching `selector` that has a size must have been painted on
   * (an empty canvas is in the document long before its chart), and the painting must have
   * stopped for `QUIET_WINDOW_MS`, so a chart's animation has finished.
   */
  drawn?: boolean;
}

/**
 * Waits until `expected` is shown, then until the main thread stays quiet, and returns the times
 * relative to `from`: `'navigation'` (page start), `'input'` (the last pointer down or text
 * input, so the click itself and Playwright's checks are not counted) or the last performance
 * mark of that name (see `markFileChange`).
 */
export async function waitUntilSettled(
  page: Page,
  expected: Expected,
  from: 'navigation' | 'input' | { mark: string },
): Promise<Timing> {
  return page.evaluate(
    async ({ selector, text, drawn, from, quietWindow, timeout }) => {
      const perf = (window as unknown as PerfWindow).__perf;
      const canvasDraws = () =>
        [...document.querySelectorAll<HTMLCanvasElement>(selector)]
          .filter((canvas) => {
            const box = canvas.getBoundingClientRect();
            return box.width > 0 && box.height > 0;
          })
          .map((canvas) => perf.canvasDraws.get(canvas));
      const isDrawn = () => {
        const draws = canvasDraws();
        return draws.length > 0 && draws.every((d) => d !== undefined);
      };
      const lastDraw = () =>
        canvasDraws().reduce((latest, d) => Math.max(latest, d?.last ?? 0), 0);
      const isShown = () =>
        (!drawn || isDrawn()) &&
        [...document.querySelectorAll(selector)].some((element) => {
          const box = element.getBoundingClientRect();
          return (
            box.width > 0 &&
            box.height > 0 &&
            box.bottom > 0 &&
            box.top < window.innerHeight &&
            (text === undefined || (element.textContent ?? '').includes(text))
          );
        });
      const waitStart = performance.now();
      while (!isShown()) {
        if (performance.now() - waitStart > timeout) {
          throw new Error(
            `${selector}${text === undefined ? '' : ` with "${text}"`} not shown`,
          );
        }
        await perf.nextFrame();
      }
      const visibleAt = performance.now();
      let start: number;
      if (from === 'navigation') {
        start = 0;
      } else if (from === 'input') {
        start = perf.lastInput;
      } else {
        const marks = performance.getEntriesByName(from.mark, 'mark');
        if (marks.length === 0) {
          throw new Error(`no performance mark "${from.mark}"`);
        }
        start = marks[marks.length - 1].startTime;
      }
      const lastEnd = () =>
        Math.max(
          drawn ? lastDraw() : 0,
          perf.longTasks.reduce(
            (latest, task) => Math.max(latest, task.end),
            0,
          ),
        );
      while (performance.now() - Math.max(visibleAt, lastEnd()) < quietWindow) {
        if (performance.now() - visibleAt > timeout) {
          throw new Error('main thread never became quiet');
        }
        await perf.sleep(100);
      }
      const settledAt = Math.max(visibleAt, lastEnd());
      const tasks = perf.longTasks
        .filter((t) => t.end > start && t.start < settledAt)
        .map((t) => Math.min(t.end, settledAt) - Math.max(t.start, start));
      return {
        visible: Math.round(visibleAt - start),
        settled: Math.round(settledAt - start),
        longTasksTotal: Math.round(tasks.reduce((sum, t) => sum + t, 0)),
        longestTask: Math.round(Math.max(0, ...tasks)),
        ...(drawn
          ? {
              firstDraw: Math.round(
                canvasDraws().reduce(
                  (latest, d) => Math.max(latest, d?.first ?? 0),
                  0,
                ) - start,
              ),
              lastDraw: Math.round(lastDraw() - start),
            }
          : {}),
      };
    },
    {
      ...expected,
      from,
      quietWindow: QUIET_WINDOW_MS,
      timeout: WAIT_TIMEOUT_MS,
    },
  );
}

/**
 * Sets the performance mark `name` when the app gets the files of `chooser`: on the `change` event
 * of its file input, which Playwright's `setFiles` fires after handing over the files.
 */
export async function markFileChange(
  chooser: FileChooser,
  name: string,
): Promise<void> {
  await chooser.element().evaluate((input, mark) => {
    input.addEventListener('change', () => performance.mark(mark), {
      capture: true,
      once: true,
    });
  }, name);
}

/** The app's spinner: a modal (`UIAlert.createLoadingModal`), not an `ion-loading`. */
const SPINNER = 'ion-modal.loading-modal';

/**
 * Watches for the app's spinner from now on, for `spinnerGoneAfterInput`. Called before the input
 * that starts the work: the spinner only appears once the app has begun, so looking for no
 * spinner right after the input passes before anything happened.
 */
export async function watchSpinner(page: Page): Promise<void> {
  await page.evaluate((spinner) => {
    const perf = (window as unknown as PerfWindow).__perf;
    // A spinner of an earlier step (the backup before Undo is offered) may still be closing.
    const earlier = new Set(document.querySelectorAll(spinner));
    perf.spinnerGone = new Promise((resolve) => {
      let shown: Element | undefined;
      const observer = new MutationObserver(() => {
        shown ??= [...document.querySelectorAll(spinner)].find(
          (element) => !earlier.has(element),
        );
        if (shown && !shown.isConnected) {
          observer.disconnect();
          resolve(performance.now());
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
    });
  }, SPINNER);
}

/** Waits until the spinner seen by `watchSpinner` is gone; the time from the last input. */
export async function spinnerGoneAfterInput(
  page: Page,
): Promise<{ settled: number }> {
  return page.evaluate(async (timeout) => {
    const perf = (window as unknown as PerfWindow).__perf;
    if (!perf.spinnerGone) {
      throw new Error('watchSpinner was not called');
    }
    const gone = await Promise.race([
      perf.spinnerGone,
      perf.sleep(timeout).then(() => {
        throw new Error('no spinner came and went');
      }),
    ]);
    if (gone < perf.lastInput) {
      throw new Error('the spinner was gone before the last input');
    }
    return { settled: Math.round(gone - perf.lastInput) };
  }, WAIT_TIMEOUT_MS);
}

/**
 * Milliseconds from the last input until the app started a download, from the page's clock. Call
 * it after Playwright reported the download.
 */
export async function downloadAfterInput(page: Page): Promise<number> {
  return page.evaluate(() => {
    const perf = (window as unknown as PerfWindow).__perf;
    const started = perf.downloads.find((time) => time >= perf.lastInput);
    if (started === undefined) {
      throw new Error('no download link was clicked after the last input');
    }
    return Math.round(started - perf.lastInput);
  });
}

export interface FrameStats {
  frames: number;
  /** 95th percentile of the frame intervals. */
  p95Frame: number;
  longestFrame: number;
  /** Frames that took longer than 50 ms (below 20 fps). */
  slowFrames: number;
}

/** A tap until its result has settled, and how smooth the screen stayed (see `measureTap`). */
export type TapTiming = Timing &
  Pick<FrameStats, 'longestFrame' | 'slowFrames'>;

/**
 * Taps and waits until `expected` is shown and the main thread is quiet (`waitUntilSettled`). The
 * frames count until then: how long the tap stayed unanswered. With `'quiet'` they also count
 * through the second without a long task that follows, for content that starts to move only once it
 * is shown: a graph that draws holds up frames with work too short for a long task, which no other
 * value shows.
 */
export async function measureTap(
  page: Page,
  tap: () => Promise<void>,
  expected: Expected,
  framesUntil: 'settled' | 'quiet' = 'settled',
): Promise<TapTiming> {
  await recordFrames(page);
  await tap();
  const shown = await waitUntilSettled(page, expected, 'input');
  const { longestFrame, slowFrames } = await recordedFrames(
    page,
    shown.settled + (framesUntil === 'quiet' ? QUIET_WINDOW_MS : 0),
  );
  return { ...shown, longestFrame, slowFrames };
}

/**
 * Records the start of every frame from now on, e.g. before a tap that starts a transition, for
 * `recordedFrames`. Only while recording, so the other measurements do not pay for it.
 */
async function recordFrames(page: Page): Promise<void> {
  await page.evaluate(() =>
    (window as unknown as PerfWindow).__perf.recordFrames(),
  );
}

/**
 * Stops the recording of `recordFrames` and returns the frames of the `duration` milliseconds
 * after the last input: how smooth the screen stayed while the app did that work. The first frame
 * runs from the input itself, so work that starts with the tap counts too.
 */
async function recordedFrames(
  page: Page,
  duration: number,
): Promise<FrameStats> {
  return page.evaluate((duration) => {
    const perf = (window as unknown as PerfWindow).__perf;
    const start = perf.lastInput;
    const times = [
      start,
      // `duration` is rounded, and the frame it ends with belongs to it.
      ...(perf.frames ?? []).filter(
        (time) => time > start && time < start + duration + 1,
      ),
    ];
    perf.frames = undefined;
    const frames = times.slice(1).map((time, i) => time - times[i]);
    const sorted = [...frames].sort((a, b) => a - b);
    return {
      frames: frames.length,
      p95Frame: Math.round(sorted[Math.floor(sorted.length * 0.95)] ?? 0),
      longestFrame: Math.round(Math.max(0, ...frames)),
      slowFrames: frames.filter((f) => f > 50).length,
    };
  }, duration);
}

let machineLoad: { testId: string; busy: number } | undefined;

/**
 * Measures how much of all cores' CPU time the machine uses, before the test starts the app and
 * again after the measurement, for load that started meanwhile: the lowest share of five 200 ms
 * samples, so the test's own browser starting or settling does not count, but other test runs or
 * builds do. The higher share of both goes into the test's `PERF` lines as `machineBusy`
 * (percent); above `BUSY_LIMIT` the test prints a warning, and `busyNote` adds it to failed
 * budgets.
 */
export async function measureMachineLoad(
  testInfo: TestInfo,
  when: 'before' | 'after',
): Promise<void> {
  const sample = async () => {
    const before = cpus().map((cpu) => cpu.times);
    await new Promise((resolve) => setTimeout(resolve, 200));
    let total = 0;
    let idle = 0;
    cpus().forEach(({ times: after }, i) => {
      const sum = (t: typeof after) => t.user + t.nice + t.sys + t.irq + t.idle;
      total += sum(after) - sum(before[i]);
      idle += after.idle - before[i].idle;
    });
    return total > 0 ? 1 - idle / total : 0;
  };
  let busy = 1;
  for (let i = 0; i < 5; i++) {
    busy = Math.min(busy, await sample());
  }
  const earlier = when === 'after' ? (busyAround(testInfo) ?? 0) : 0;
  machineLoad = { testId: testInfo.testId, busy: Math.max(earlier, busy) };
  if (busy > BUSY_LIMIT) {
    const moment = when === 'before' ? 'before' : 'after the measurement of';
    const warning =
      `machine ${Math.round(busy * 100)} % busy ${moment} "${testInfo.title}": ` +
      'the values are not comparable with the budgets; run again on an idle machine';
    console.log(`PERF-WARNING ${warning}`);
    testInfo.annotations.push({ type: 'warning', description: warning });
  }
}

/** How busy the machine was around this test's measurement (0–1), if it was measured. */
function busyAround(testInfo: TestInfo): number | undefined {
  return machineLoad?.testId === testInfo.testId ? machineLoad.busy : undefined;
}

/** A hint for a failed budget when the machine was busy around the test, otherwise ''. */
export function busyNote(testInfo: TestInfo): string {
  const busy = busyAround(testInfo);
  return busy !== undefined && busy > BUSY_LIMIT
    ? `, machine ${Math.round(busy * 100)} % busy`
    : '';
}

export interface ScrollResult {
  /** From the first scroll step until the screen heights asked for are scrolled. */
  duration: number;
  /** Screen heights scrolled. */
  screens: number;
  /** `duration` per screen height scrolled: the cost of a screen. */
  perScreen: number;
  frames: number;
  /** Frames that took longer than 50 ms (below 20 fps). */
  slowFrames: number;
  longestFrame: number;
  longestTask: number;
}

/**
 * Scrolls the virtual list that contains `firstItem` (a selector) down by `stepScreens` screen heights per
 * frame until `screens` screen heights are scrolled, like a fast fling. The list is the building
 * block `app-virtual-list`, whose `ion-content` scrolls. Fails if the list ends before.
 */
export async function scrollListBy(
  page: Page,
  firstItem: string,
  screens: number,
  stepScreens = 3,
): Promise<ScrollResult> {
  return page.evaluate(
    async ({ firstItem, screens, stepScreens }) => {
      const perf = (window as unknown as PerfWindow).__perf;
      const scroller = document
        .querySelector(firstItem)
        ?.closest('[data-virtual-list]')
        ?.closest('ion-content')
        ?.shadowRoot?.querySelector<HTMLElement>('.inner-scroll');
      if (!scroller) {
        throw new Error(`No virtual list around ${firstItem}`);
      }
      const nextFrame = perf.nextFrame;
      await nextFrame();
      const startTop = scroller.scrollTop;
      const start = performance.now();
      const frames: number[] = [];
      let previous = start;
      const target = startTop + scroller.clientHeight * screens;
      // Twice the ideal step count leaves room for row height corrections; more means the list ended or got stuck.
      const maxSteps = Math.ceil(screens / stepScreens) * 2;
      while (scroller.scrollTop < target) {
        if (frames.length >= maxSteps) {
          throw new Error(
            `scrolled only ${Math.round((scroller.scrollTop - startTop) / scroller.clientHeight)} of ${screens} screens`,
          );
        }
        scroller.scrollTop += scroller.clientHeight * stepScreens;
        await nextFrame();
        const now = performance.now();
        frames.push(now - previous);
        previous = now;
      }
      const end = performance.now();
      const scrolled = (scroller.scrollTop - startTop) / scroller.clientHeight;
      const tasks = perf.longTasks
        .filter((t) => t.end > start && t.start < end)
        .map((t) => t.end - t.start);
      return {
        duration: Math.round(end - start),
        screens: Math.round(scrolled),
        perScreen: Math.round(((end - start) / scrolled) * 10) / 10,
        frames: frames.length,
        slowFrames: frames.filter((f) => f > 50).length,
        longestFrame: Math.round(Math.max(0, ...frames)),
        longestTask: Math.round(Math.max(0, ...tasks)),
      };
    },
    { firstItem, screens, stepScreens },
  );
}

/**
 * Prints a measurement as one `PERF {…}` line (collect them over runs with
 * `grep '^PERF'`) and attaches all of a test's values to the report.
 */
export function report(
  testInfo: TestInfo,
  brews: number,
  name: string,
  values: Record<string, number>,
): void {
  const busy = busyAround(testInfo);
  const entry = {
    brews,
    name,
    cpuThrottling: CPU_THROTTLING,
    ...(busy === undefined ? {} : { machineBusy: Math.round(busy * 100) }),
    ...values,
  };
  console.log(`PERF ${JSON.stringify(entry)}`);
  testInfo.annotations.push({
    type: 'perf',
    description: `${name}: ${Object.entries(values)
      .map(([key, value]) => `${key} ${value}`)
      .join(', ')}`,
  });
}

/**
 * The live graph while a brew runs, in the browser (e2e/perf/live-graph.perf.ts) and on a phone
 * (e2e/device/live-graph.device.ts): its canvases in the brew form and maximized (brew-flow), and
 * the length of each of the two windows measured one after the other. The graph redraws all of its
 * points, so the second window, with 300 to 600 values per line, is the costlier one.
 */
export const LIVE_GRAPH = {
  windowMs: 30_000,
  canvases: {
    form: 'brew-brewing-graph .uplot canvas',
    maximized: 'brew-flow .uplot canvas',
  },
} as const;

export type LiveGraphView = keyof typeof LIVE_GRAPH.canvases;

export interface StreamResult {
  /** Measured time, from the first to the last frame. */
  duration: number;
  frames: number;
  /** 95th percentile of the frame intervals. */
  p95Frame: number;
  longestFrame: number;
  /** Frames that took longer than 50 ms (below 20 fps). */
  slowFrames: number;
  /** Long tasks in the measured time: their sum and the longest one. */
  longTasksTotal: number;
  longestTask: number;
  /** Frames in which the canvases of `selector` were painted on. */
  paints: number;
  /** Longest time between two of those frames: how long the graph showed old values. */
  longestPaintGap: number;
}

/**
 * Watches the canvases of `selector` every frame for `durationMs` while the app feeds them on its
 * own, e.g. the live graph while a brew runs. A painting call between two frames counts as one
 * paint, so `paints` is how often the graph caught up with new values.
 */
export async function measureStream(
  page: Page,
  selector: string,
  durationMs: number,
): Promise<StreamResult> {
  return page.evaluate(
    async ({ selector, durationMs }) => {
      const perf = (window as unknown as PerfWindow).__perf;
      const canvases = [
        ...document.querySelectorAll<HTMLCanvasElement>(selector),
      ].filter((canvas) => {
        const box = canvas.getBoundingClientRect();
        return box.width > 0 && box.height > 0;
      });
      if (canvases.length === 0) {
        throw new Error(`no visible canvas ${selector}`);
      }
      const lastDraw = () =>
        canvases.reduce(
          (latest, canvas) =>
            Math.max(latest, perf.canvasDraws.get(canvas)?.last ?? 0),
          0,
        );
      await perf.nextFrame();
      const start = performance.now();
      const frames: number[] = [];
      const paints: number[] = [];
      let previous = start;
      let drawn = lastDraw();
      while (previous - start < durationMs) {
        await perf.nextFrame();
        const now = performance.now();
        frames.push(now - previous);
        previous = now;
        const last = lastDraw();
        if (last !== drawn) {
          paints.push(now);
          drawn = last;
        }
      }
      const end = previous;
      const sorted = [...frames].sort((a, b) => a - b);
      const gaps = paints.map(
        (at, i) => at - (i === 0 ? start : paints[i - 1]),
      );
      const tasks = perf.longTasks
        .filter((t) => t.end > start && t.start < end)
        .map((t) => Math.min(t.end, end) - Math.max(t.start, start));
      return {
        duration: Math.round(end - start),
        frames: frames.length,
        p95Frame: Math.round(sorted[Math.floor(sorted.length * 0.95)] ?? 0),
        longestFrame: Math.round(Math.max(0, ...frames)),
        slowFrames: frames.filter((f) => f > 50).length,
        longTasksTotal: Math.round(tasks.reduce((sum, t) => sum + t, 0)),
        longestTask: Math.round(Math.max(0, ...tasks)),
        paints: paints.length,
        longestPaintGap: Math.round(
          Math.max(0, ...gaps, end - (paints.at(-1) ?? start)),
        ),
      };
    },
    { selector, durationMs },
  );
}
