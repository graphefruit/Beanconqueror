import { expect, type Page } from '@playwright/test';

import {
  BREW_FORM,
  doneButton,
  saveBrew,
  startButton,
  uncovered,
} from '../support/brew-form';
import type { SyntheticDataSet } from '../support/synthetic-data';
import {
  LIVE_GRAPH,
  measureTap,
  waitUntilSettled,
  type PerfWindow,
  type TapTiming,
} from './perf';

/**
 * The start that opens the live view by itself ("Maximize real-time graph on timer start"), the way
 * back into the form after "Done", and whether every reading in between is recorded. Shared by the
 * browser (e2e/perf/live-graph.perf.ts) and a phone (e2e/device/live-graph.device.ts); in both the
 * simulation of the browser build sends the readings.
 *
 * The app opens the live view only when a device is connected, and the simulation is none. Here a
 * thermometer is connected that stays silent: a scale would add readings and commands of its own.
 */

/** The simulation sends one reading of every line this often; without a machine nothing else does. */
const SIMULATION_MS = 100;

export const THERMOMETER = { id: 'AA:BB:CC:DD:EE:0B', name: 'ThermaQ Blue' };

type OnThermometer = (device: typeof THERMOMETER) => void;

/** What the page notes, see `plugInThermometer`, `recordReadings` and `saveAndCountReadings`. */
interface LiveStartWindow extends PerfWindow {
  /** What every `Platform.is` of the app reads. */
  Ionic: { platforms: string[] };
  __thermometerConnected?: boolean;
  __readings: {
    /** When the simulation sent its readings. */
    sent: number[];
    /** When the live view drew a line of readings. */
    drawn: number[];
    saved?: Omit<ReadingCount, 'sent'>;
  };
}

export interface LiveStart extends TapTiming {
  /** From the tap until the live view drew the first reading. */
  firstReading: number;
  /** Longest time the live view then showed old readings, until the main thread was quiet. */
  longestPaintGap: number;
}

/** Readings of each line: sent by the simulation, and in the flow profile of the saved brew. */
export interface ReadingCount {
  sent: number;
  savedWeight: number;
  savedPressure: number;
  savedTemperature: number;
}

/**
 * `data` whose brews were all made with its espresso method, so that a new brew is one as well: only
 * there a pressure sensor counts, and with it the graph draws every line that the simulation sends.
 */
export function brewedAsEspresso(data: SyntheticDataSet): SyntheticDataSet {
  const espresso = data.PREPARATION.find(
    ({ style_type }) => style_type === 'ESPRESSO',
  );
  if (!espresso) {
    throw new Error('the data have no espresso method');
  }
  const method_of_preparation = espresso.config.uuid;
  return {
    ...data,
    BREWS: data.BREWS.map((brew) => ({ ...brew, method_of_preparation })),
  };
}

/** `data` with the settings of a user whose "Start" opens the live view. */
export function withLiveViewOnStart(
  data: SyntheticDataSet,
  milliseconds = false,
): object {
  const settings = {
    ...data.SETTINGS[0],
    bluetooth_scale_maximize_on_start_timer: true,
    brew_milliseconds: milliseconds,
    temperature_id: THERMOMETER.id,
    temperature_type: 'ETI',
    // The app notes a connection in its settings when the last one is some minutes ago, and its
    // automatic backup would then run into the measurement. A date far ahead keeps it from that.
    known_bluetooth_devices: [
      {
        kind: 'TEMPERATURE',
        type: 'ETI',
        ...THERMOMETER,
        label: '',
        last_connected: Date.UTC(2100, 0, 1) / 1000,
        platform: 'android',
      },
    ],
    // Its message could still be leaving the screen when the brew starts.
    bluetooth_devices_show_connection_messages: false,
  };
  return { ...data, SETTINGS: [settings] };
}

/**
 * Puts a Bluetooth plugin in place that finds and connects the thermometer. Runs in the page
 * before the app connects its devices, a few seconds after its start.
 */
export function plugInThermometer(thermometer: typeof THERMOMETER): void {
  const done = () => Promise.resolve();
  Object.defineProperty(window, 'ble', {
    configurable: true,
    value: {
      withPromises: { isEnabled: done, stopScan: done, disconnect: done },
      startScanWithOptions: (
        _services: string[],
        _options: object,
        found: OnThermometer,
      ) => found(thermometer),
      autoConnect: (_id: string, connected: OnThermometer) =>
        connected(thermometer),
      startNotification: () => {
        (window as unknown as LiveStartWindow).__thermometerConnected = true;
      },
    },
  });
}

async function waitForThermometer(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(
          () => (window as unknown as LiveStartWindow).__thermometerConnected,
        ),
      { message: 'the app connected the thermometer', timeout: 30_000 },
    )
    .toBe(true);
}

/**
 * Taps "Start" in the open form and measures until the live view it opens has settled. The frames
 * count until the page is quiet, because the view begins to draw only once it is shown.
 */
export async function measureLiveStart(page: Page): Promise<LiveStart> {
  await waitForThermometer(page);
  // The form is at rest before the tap, so only the start is measured.
  await waitUntilSettled(page, { selector: BREW_FORM.fields }, 'input');
  await recordReadings(page);
  const opening = await measureTap(
    page,
    () => startButton(page).click(),
    { selector: LIVE_GRAPH.canvases.maximized },
    'quiet',
  );
  return { ...opening, ...(await drawnReadings(page)) };
}

/**
 * Taps "Done" in the live view and measures until the form is back and has settled. The frames
 * count until the page is quiet, because the form shows and draws the whole brew again.
 */
export function measureBackToForm(page: Page): Promise<TapTiming> {
  return measureTap(
    page,
    () => doneButton(page).click(),
    { selector: uncovered(BREW_FORM.save) },
    'quiet',
  );
}

/** Notes from now on when the simulation sends readings and when the live view draws them. */
async function recordReadings(page: Page): Promise<void> {
  const watched = {
    period: SIMULATION_MS,
    canvas: LIVE_GRAPH.canvases.maximized,
  };
  await page.evaluate(({ period, canvas }) => {
    const readings: LiveStartWindow['__readings'] = { sent: [], drawn: [] };
    (window as unknown as LiveStartWindow).__readings = readings;

    type Handler = (...args: unknown[]) => void;
    const repeat = window.setInterval.bind(window);
    window.setInterval = ((
      handler: Handler,
      ms?: number,
      ...args: unknown[]
    ) => {
      const send: Handler = (...given) => {
        readings.sent.push(performance.now());
        handler(...given);
      };
      return repeat(ms === period ? send : handler, ms, ...args);
    }) as typeof window.setInterval;

    const context = CanvasRenderingContext2D.prototype;
    const stroke = context.stroke as (...path: [] | [Path2D]) => void;
    context.stroke = function (...path: [] | [Path2D]) {
      // The graph draws the line of a series as a path of its own, axes and marks without one.
      if (path.length > 0 && this.canvas.matches(canvas)) {
        readings.drawn.push(performance.now());
      }
      stroke.apply(this, path);
    };
  }, watched);
}

/**
 * When the live view drew its first reading, from the tap on, and the longest time it showed old
 * ones since then. Drawing without a new reading, e.g. for a mark, does not count.
 */
function drawnReadings(
  page: Page,
): Promise<Pick<LiveStart, 'firstReading' | 'longestPaintGap'>> {
  return page.evaluate(() => {
    const { __perf: perf, __readings: readings } =
      window as unknown as LiveStartWindow;
    const { sent, drawn } = readings;
    const fresh = drawn.filter((at, i) =>
      sent.some((time) => time <= at && time > (drawn[i - 1] ?? 0)),
    );
    if (fresh.length === 0) {
      throw new Error('the live view drew no reading');
    }
    const gaps = [...fresh.slice(1), performance.now()].map(
      (at, i) => at - fresh[i],
    );
    return {
      firstReading: Math.round(fresh[0] - perf.lastInput),
      longestPaintGap: Math.round(Math.max(...gaps)),
    };
  });
}

/**
 * Saves the brew from the form and counts its readings, as the app turns them into the text of the
 * graph file. The app writes such a file only with Capacitor, which the simulation has to do
 * without, so Ionic gets to see it for the save.
 */
export async function saveAndCountReadings(page: Page): Promise<ReadingCount> {
  await page.evaluate(() => {
    const { Ionic: ionic, __readings: readings } =
      window as unknown as LiveStartWindow;
    ionic.platforms.push('capacitor');
    type Line = 'weight' | 'pressureFlow' | 'temperatureFlow';
    const stringify = JSON.stringify;
    JSON.stringify = ((...args: Parameters<typeof stringify>) => {
      const flow = args[0] as Partial<Record<Line, unknown[]>> | undefined;
      if (flow?.weight && flow.pressureFlow && flow.temperatureFlow) {
        readings.saved = {
          savedWeight: flow.weight.length,
          savedPressure: flow.pressureFlow.length,
          savedTemperature: flow.temperatureFlow.length,
        };
      }
      return stringify(...args);
    }) as typeof stringify;
  });
  await saveBrew(page);
  return page.evaluate(() => {
    const { sent, saved } = (window as unknown as LiveStartWindow).__readings;
    if (!saved) {
      throw new Error('the app wrote no flow profile');
    }
    return { sent: sent.length, ...saved };
  });
}

/** Everything the simulation sent is in the saved brew. */
export function expectNoReadingLost({ sent, ...saved }: ReadingCount): void {
  expect(saved, 'a reading was lost').toEqual({
    savedWeight: sent,
    savedPressure: sent,
    savedTemperature: sent,
  });
}
