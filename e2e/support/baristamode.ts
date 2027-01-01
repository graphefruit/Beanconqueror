import {
  expect,
  type Locator,
  type Page,
  type WebSocketRoute,
} from '@playwright/test';

import { openFromProfile } from './profile';
import { seedDatabase } from './seed';
import { readStoredValue } from './stored-values';
import {
  generateDataSet,
  SANREMO_URL,
  type SyntheticBaristamodeBrew,
  type SyntheticDataSet,
} from './synthetic-data';

/**
 * Data and helpers for the tests of the barista mode: six shots of a Sanremo YOU, two of them
 * today, one more this week, one more this month and two older ones, so that every time window
 * of the statistics counts other shots. The browser clock is set to `SHOT_TEST_NOW`, a Thursday.
 */

export const SHOT_TEST_NOW = new Date('2026-03-12T09:00:00+01:00');

export interface ShotValues {
  /** Local time, as `new Date()` reads it in the test's time zone. */
  at: string;
  profile: string;
  desired: number;
  weight: number;
  time: number;
  temperature: number;
  water: number;
  flowProfile?: boolean;
  visualizerId?: string;
}

/** The shots, newest first: the order of the shot list. */
export const SHOTS = {
  /** Today, perfect (offset 0.1 g), with a graph. */
  latest: {
    at: '2026-03-12T08:40:00+01:00',
    profile: 'P1',
    desired: 36,
    weight: 36.1,
    time: 27,
    temperature: 93.5,
    water: 41.2,
    flowProfile: true,
  },
  /** Today, excellent (0.4 g), without temperature and graph. */
  today: {
    at: '2026-03-12T08:10:00+01:00',
    profile: 'P2',
    desired: 40,
    weight: 40.4,
    time: 30,
    temperature: 0,
    water: 47,
  },
  /** This week, good (0.8 g), with a graph and uploaded to Visualizer. */
  week: {
    at: '2026-03-10T17:00:00+01:00',
    profile: 'P3',
    desired: 18,
    weight: 18.8,
    time: 24,
    temperature: 92,
    water: 21.6,
    flowProfile: true,
    visualizerId: 'shot-42',
  },
  /** This month, a miss (1.5 g). */
  month: {
    at: '2026-03-03T09:00:00+01:00',
    profile: 'P1',
    desired: 36,
    weight: 37.5,
    time: 33,
    temperature: 93,
    water: 44,
  },
  /** December, within the charts of the monthly view, good (1.0 g). */
  december: {
    at: '2025-12-20T10:00:00+01:00',
    profile: 'P2',
    desired: 40,
    weight: 39,
    time: 29,
    temperature: 93,
    water: 45,
  },
  /** Last summer, by hand: no target, so the whole weight counts as offset. */
  manual: {
    at: '2025-06-15T10:00:00+02:00',
    profile: 'M',
    desired: 0,
    weight: 30.2,
    time: 28,
    temperature: 0,
    water: 33,
  },
} as const satisfies Record<string, ShotValues>;

export type ShotName = keyof typeof SHOTS;

export function shotUuid(name: ShotName): string {
  const index = Object.keys(SHOTS).indexOf(name) + 1;
  return `shot-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

/** The generated data with one bean, no brews and the shots above on its Sanremo YOU. */
export function createShotDataSet(
  shots: readonly ShotName[] = Object.keys(SHOTS) as ShotName[],
): SyntheticDataSet {
  const base = generateDataSet({
    brews: 0,
    beans: 1,
    shots: 1,
    endDate: SHOT_TEST_NOW,
  });
  const [template] = base.BARISTAMODE_BREWS;
  const shot = (name: ShotName): SyntheticBaristamodeBrew => {
    const values: ShotValues = SHOTS[name];
    const uuid = shotUuid(name);
    const time = Math.floor(new Date(values.at).getTime() / 1000);
    return {
      ...template,
      pressure_profile: values.profile,
      desired_beverage_quantity: values.desired,
      brew_beverage_quantity: values.weight,
      brew_time: values.time,
      brew_time_milliseconds: 0,
      brew_temperature: values.temperature,
      water_volume_intake: values.water,
      flow_profile: values.flowProfile
        ? `baristamode/${uuid}_flow_profile.json`
        : '',
      customInformation: { visualizer_id: values.visualizerId ?? '' },
      config: {
        ...template.config,
        uuid,
        unix_timestamp: time,
        created_at: time * 1000,
      },
    };
  };
  return { ...base, BARISTAMODE_BREWS: shots.map(shot) };
}

/** The first answer of the machine's `/api/runtime`, read from a Sanremo YOU that was off. */
export const SANREMO_RUNTIME_OFF = {
  status: 0,
  description: 'OFF',
  statusPhase: 0,
  alarms: 0,
  warnings: 0,
  tempBoilerCoffe: 77.1,
  tempBolierServices: 91.9,
  pumpServicesPress: 0,
  pumpPress: 0,
  counterVol: 0,
  realtimeFlow: 0,
  setPressPaddle: 0.0,
  inetTime: { YY: 26, MM: 3, DD: 12, h: 9, m: 0 },
};

/** What the machine reports at one moment of a shot; its socket sends most values times ten. */
export interface MachineStatus {
  /** Milliseconds since the start of the shot. */
  at: number;
  /** 1–3 for P1–P3, 4 for a shot by hand, 0 when none runs. */
  program: number;
  bar: number;
  /** Millilitres since the start of the shot, and per second. */
  volume: number;
  flow: number;
}

/** The statuses of a shot of `seconds`, three a second, and the one that shows its end. */
export function machineShot(program: number, seconds: number): MachineStatus[] {
  const statuses = Array.from({ length: seconds * 3 }, (_, index) => {
    const second = index / 3;
    return {
      at: Math.round(second * 1000),
      program,
      bar: Math.min(9, 3 * second),
      volume: 2 * second,
      flow: 2,
    };
  });
  const end = { program: 0, bar: 0, volume: 2 * seconds, flow: 0 };
  return [...statuses, { at: seconds * 1000, ...end }];
}

/**
 * A Sanremo YOU on the network: its connection check answers as the real machine does, and its
 * socket (port 81) accepts the app and stays silent until it plays a shot.
 */
export async function connectMachine(page: Page): Promise<MachineSocket> {
  await page.route(`${SANREMO_URL}/**`, (route) =>
    route.fulfill({
      status: 200,
      json: route.request().url().endsWith('/api/scheduler')
        ? { enabled: 0 }
        : SANREMO_RUNTIME_OFF,
    }),
  );
  let open: WebSocketRoute | undefined;
  let accepting = true;
  await page.routeWebSocket(/^ws:\/\/sanremo\.test:81\/?$/, async (socket) => {
    if (!accepting) {
      await socket.close();
      return;
    }
    open = socket;
    socket.onMessage(() => undefined);
  });
  return {
    drop: async () => {
      accepting = false;
      await open?.close();
      open = undefined;
    },
    accept: () => {
      accepting = true;
    },
    play: async (statuses) => {
      const now = () => page.evaluate(() => Date.now());
      const begin = await now();
      // The clock of the page also runs by itself: only what is missing is added.
      const runTo = async (at: number) => {
        const missing = begin + at - (await now());
        if (missing > 0) {
          await page.clock.runFor(missing);
        }
      };
      for (const { at, program, bar, volume, flow } of statuses) {
        await runTo(at);
        open?.send(
          JSON.stringify({
            ...SANREMO_RUNTIME_OFF,
            status: 1,
            description: 'ON',
            groupStatus: program,
            statusPhase: program === 0 ? 0 : 1,
            pumpPress: Math.round(bar * 10),
            counterVol: Math.round(volume * 10),
            realtimeFlow: flow * 10,
          }),
        );
      }
      // The app looks at the last status a tenth of a second later.
      await page.clock.runFor(1000);
    },
  };
}

/** The machine's socket, to pull a shot, or to lose the connection and let the app connect again. */
export interface MachineSocket {
  /** Closes the open socket and every new one at once, as a machine that went away. */
  drop(): Promise<void>;
  /** Accepts new sockets again. */
  accept(): void;
  /** Sends the statuses at their time; the clock of the page runs with them. */
  play(statuses: readonly MachineStatus[]): Promise<void>;
}

/** Starts the app as an installation that holds `data`, with the clock at `SHOT_TEST_NOW`. */
export async function startWithShots(
  page: Page,
  data: object = createShotDataSet(),
): Promise<void> {
  await page.clock.install({ time: SHOT_TEST_NOW });
  await seedDatabase(page, data);
  await page.goto('/');
  await expect(page).toHaveURL(/\/home\/dashboard$/);
}

/** Opens the barista mode from the profile, which starts on the machine's screen. */
export async function openBaristaMode(page: Page): Promise<void> {
  await openFromProfile(page, 'Baristamode');
  await expect(page).toHaveURL(/\/baristamode\/barista$/);
}

/**
 * Shows a screen of the barista mode the way the router does, without a reload and without the
 * machine's screen, which would connect to the machine first.
 */
export async function showBaristaTab(
  page: Page,
  tab: 'brews' | 'statistics',
): Promise<void> {
  const route = `/baristamode/${tab}`;
  await page.evaluate((path) => {
    history.pushState({}, '', path);
    dispatchEvent(new PopStateEvent('popstate'));
  }, route);
  await expect(page).toHaveURL(new RegExp(`${route}$`));
}

/** The tab bar of the barista mode. */
export function baristaTabs(page: Page): Locator {
  return page.getByRole('tablist').filter({
    has: page.getByRole('tab', { name: 'Baristamode', exact: true }),
  });
}

/** The barista mode's shot list; the hidden pages of the app have lists of their own. */
export function shotList(page: Page): Locator {
  return page.locator('app-baristamode-brews');
}

/** The rendered shot cards. A card has no role or name, so it is found by its element. */
export function shotCards(page: Page): Locator {
  return shotList(page).locator('baristamode-brew-information');
}

const OPTIONS_FOR = 'More actions for the brew of ';

/**
 * The card of the shot pulled at `when` ("12.03.2026 08:40"). Its heading has no name of its
 * own (date and time are two elements in a title), so the card is found by its menu button.
 */
export function shotCard(page: Page, when: string): Locator {
  return shotCards(page).filter({
    has: page.getByRole('button', { name: OPTIONS_FOR + when, exact: true }),
  });
}

/**
 * The times of all shots in the order of the list. The list renders only the cards near the
 * screen, so it is scrolled through from the top.
 */
export async function shotTimes(page: Page): Promise<string[]> {
  const scroller = async (step: 'top' | 'next') =>
    shotList(page)
      .locator('ion-content')
      .evaluate((content, step) => {
        const element =
          content.shadowRoot?.querySelector<HTMLElement>('.inner-scroll');
        if (!element) {
          throw new Error('The shot list is not inside an ion-content');
        }
        element.scrollTop =
          step === 'top' ? 0 : element.scrollTop + element.clientHeight / 2;
        element.dispatchEvent(new Event('scroll'));
        return (
          element.scrollTop + element.clientHeight >= element.scrollHeight - 1
        );
      }, step);
  const times: string[] = [];
  const read = async () => {
    const labels = await shotCards(page)
      .getByRole('button', { name: OPTIONS_FOR })
      .evaluateAll((buttons) =>
        buttons.map((button) => button.getAttribute('aria-label') ?? ''),
      );
    for (const label of labels) {
      const time = label.slice(OPTIONS_FOR.length);
      if (!times.includes(time)) {
        times.push(time);
      }
    }
  };
  await scroller('top');
  for (let atEnd = false; !atEnd;) {
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(resolve)),
    );
    await read();
    atEnd = await scroller('next');
  }
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(resolve)),
  );
  await read();
  await scroller('top');
  return times;
}

/** Opens the menu of a shot card. */
export async function openShotMenu(card: Locator): Promise<void> {
  await card.getByRole('button', { name: OPTIONS_FOR }).click();
}

export async function storedShots(
  page: Page,
): Promise<SyntheticBaristamodeBrew[]> {
  return (
    (await readStoredValue<SyntheticBaristamodeBrew[]>(
      page,
      'BARISTAMODE_BREWS',
    )) ?? []
  );
}

export function statisticsPage(page: Page): Locator {
  return page.locator('app-baristamode-statistics');
}

/** The number and label of the statistic cards in reading order. */
export async function statisticValues(
  page: Page,
): Promise<[value: string, label: string][]> {
  const cards = statisticsPage(page).locator('ion-card.dashboard-stats-card');
  const values: [string, string][] = [];
  for (const card of await cards.all()) {
    values.push([
      (await card.locator('.stat-value').innerText()).trim(),
      (await card.locator('.stat-label').innerText()).trim(),
    ]);
  }
  return values;
}
