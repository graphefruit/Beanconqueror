import type { Page } from '@playwright/test';

import type { Entry, Order } from './scale-evaluation';

/**
 * Watches in the running page what goes on between the app and its scale, without a change to the
 * app. Two things are wrapped, and each call goes on to what it was meant for:
 *
 * - the driver of the scale. Each kind of scale speaks its own bytes and some take no orders, but
 *   every driver hands its weights to `setWeight()` and gets its orders by `tare()` and
 *   `setTimer()`. So this holds for each scale the app knows, and shows what the app asks of one
 *   that cannot do it;
 * - the Bluetooth plugin (`window.ble`), for the connection.
 *
 * Nobody has to be at the scale: `pour()` puts made up grams in the place of the weight of each
 * reading that comes in, and `cutConnection()` breaks the connection.
 */

/** The driver of a scale (src/classes/devices/bluetoothDevice.ts), as far as it is needed here. */
interface Driver {
  readonly supportsTaring: boolean;
  setWeight(grams: number, ...rest: unknown[]): void;
  tare(): unknown;
  setTimer(command: Order): unknown;
}

/** What the main file of the app hands to its lazy parts, the Bluetooth service among it. */
type AppModule = Record<
  string,
  { prototype?: object; getInstance?: () => { scale: Driver | null } }
>;

type Heard = (told: unknown) => void;

interface ScaleWindow {
  ble: {
    connect(id: string, connected: Heard, broken: Heard): void;
    disconnect(id: string, done?: () => void, failed?: Heard): void;
  };
  __scale: {
    journal: Entry[];
    note(what: object): void;
    /** To be called with each new connection, once the app has made a driver for it. */
    follow(): void;
    canTare(): boolean;
    listeners(): number;
    pour(grams: number, withinMs: number): void;
    cut(toldAfterMs: number): Promise<void>;
  };
}

/** To be called as soon as the page is there, before the app connects its scale. */
export async function watchScale(page: Page): Promise<void> {
  await page.waitForFunction(
    () =>
      'ble' in window &&
      document.querySelector('script[type="module"]') !== null,
    undefined,
    { timeout: 60_000, polling: 50 },
  );
  // A production build has no hooks for tests. As a text, because Playwright would turn an import
  // in a function into one of its own.
  const app = await page.evaluateHandle<AppModule>(
    `import(document.querySelector('script[type="module"]').src)`,
  );
  await page.evaluate(watchDriver, app);
  await page.evaluate(watchConnection);
}

/** Runs in the page. */
function watchDriver(app: AppModule): void {
  const service = Object.values(app).find(
    (each) => 'scaleTarget' in (each?.prototype ?? {}),
  );
  if (!service?.getInstance) {
    throw new Error('The Bluetooth service of the app was not found');
  }
  const journal: Entry[] = [];
  const note = (what: object) =>
    void journal.push({ at: Date.now(), ...what } as Entry);

  /** The made up weight, once there is one. */
  let poured: (() => number) | undefined;
  const wrap = (kind: Driver) => {
    const { setWeight, tare, setTimer } = kind;
    kind.setWeight = function (grams, ...rest) {
      const weight = poured?.() ?? grams;
      note({ grams: weight });
      setWeight.call(this, weight, ...rest);
    };
    kind.tare = function () {
      note({ order: 'TARE' });
      return tare.call(this);
    };
    kind.setTimer = function (command) {
      note({ order: command });
      return setTimer.call(this, command);
    };
  };

  const wrapped = new Set<object>();
  /** One for each connection so far: one that was left behind can still have a listener. */
  const drivers: Driver[] = [];
  (window as unknown as ScaleWindow).__scale = {
    journal,
    note,
    follow: () => {
      const driver = service.getInstance!().scale!;
      drivers.push(driver);
      // Its methods belong to its kind, so the driver of the next connection has them wrapped.
      const kind = Object.getPrototypeOf(driver) as Driver;
      if (!wrapped.has(kind)) {
        wrapped.add(kind);
        wrap(kind);
      }
    },
    canTare: () => drivers.at(-1)!.supportsTaring,
    listeners: () =>
      drivers
        .flatMap((driver) => Object.values(driver) as unknown[])
        .map((part) => (part as { observers?: unknown[] } | null)?.observers)
        .reduce<number>((sum, observers) => sum + (observers?.length ?? 0), 0),
    pour: (grams, withinMs) => {
      const from = poured?.() ?? 0;
      const since = Date.now();
      const share = () => (Date.now() - since) / Math.max(1, withinMs);
      poured = () => from + (grams - from) * Math.min(1, share());
    },
    cut: () => Promise.reject(new Error('Nothing is connected')),
  };
}

/** Runs in the page. */
function watchConnection(): void {
  const { ble, __scale: watch } = window as unknown as ScaleWindow;
  const connect = ble.connect.bind(ble);
  const disconnect = ble.disconnect.bind(ble);

  ble.connect = (id, connected, broken) => {
    watch.note({ link: 'connect' });
    const breaks: Heard = (reason) => {
      watch.note({ link: 'lost' });
      broken(reason);
    };
    // The plugin tells the app of a connection that broke, but not of one that was ended on the
    // phone. So that message comes from here, and later if wanted: Android notices only after some
    // seconds that a scale is gone.
    watch.cut = async (toldAfterMs) => {
      await new Promise<void>((done, failed) => disconnect(id, done, failed));
      setTimeout(
        () => breaks({ id, errorMessage: 'Peripheral Disconnected' }),
        toldAfterMs,
      );
    };
    connect(
      id,
      (device) => {
        watch.note({ link: 'connected' });
        connected(device);
        watch.follow();
      },
      breaks,
    );
  };
  ble.disconnect = (...call) => {
    watch.note({ link: 'disconnect' });
    disconnect(...call);
  };
}

/** What happened since `from`, in the order in which it happened. */
export function journalSince(page: Page, from: number): Promise<Entry[]> {
  return page.evaluate(
    (since) =>
      (window as unknown as ScaleWindow).__scale.journal.filter(
        ({ at }) => at >= since,
      ),
    from,
  );
}

/** How many parts of the app listen to the scale now, to its weight as well as to its buttons. */
export function listeners(page: Page): Promise<number> {
  return page.evaluate(() =>
    (window as unknown as ScaleWindow).__scale.listeners(),
  );
}

export function canTare(page: Page): Promise<boolean> {
  return page.evaluate(() =>
    (window as unknown as ScaleWindow).__scale.canTare(),
  );
}

/**
 * From now on the readings show made up weights: they go evenly to `grams` within `withinMs`, from
 * 0 g the first time and then from where they are, and stay there. The scale itself only says when.
 */
export function pour(page: Page, grams: number, withinMs = 0): Promise<void> {
  return page.evaluate(
    ([to, ms]) => (window as unknown as ScaleWindow).__scale.pour(to, ms),
    [grams, withinMs] as const,
  );
}

/** Cuts the connection; the app hears of it `toldAfterMs` later. */
export function cutConnection(page: Page, toldAfterMs: number): Promise<void> {
  return page.evaluate(
    (ms) => (window as unknown as ScaleWindow).__scale.cut(ms),
    toldAfterMs,
  );
}

/**
 * Waits in the page until the form of a brew is there and the scale got so many orders for it, and
 * taps "Back" at once: the way from the computer takes longer than the app leaves between two
 * orders. Gives when it tapped, and when the form was gone.
 */
export function leaveFormAfter(
  page: Page,
  orders: number,
  form: { readonly whole: string; readonly back: string },
): Promise<{ left: number; gone: number }> {
  return page.evaluate(
    async ({ wanted, whole, back }) => {
      const { journal } = (window as unknown as ScaleWindow).__scale;
      const before = journal.length;
      const given = () =>
        journal.slice(before).filter((entry) => 'order' in entry).length;
      // It is in the page some moments before the form shows, when nobody can tap it yet.
      const button = () =>
        [...document.querySelectorAll<HTMLElement>(back)].find((each) =>
          each.checkVisibility(),
        );
      const until = async (reached: () => boolean) => {
        while (!reached()) {
          await new Promise((resolve) => setTimeout(resolve, 5));
        }
      };
      await until(() => button() !== undefined && given() >= wanted);
      const left = Date.now();
      button()!.click();
      await until(() => document.querySelector(whole) === null);
      return { left, gone: Date.now() };
    },
    { wanted: orders, ...form },
  );
}
